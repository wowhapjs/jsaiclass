import http from 'node:http';
import { createVerify, randomUUID } from 'node:crypto';
import { promises as fs, constants, createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(await fs.readFile(path.join(here,'../firebase-applet-config.json'),'utf8'));
const base = '/classupload';
const data = path.resolve(process.env.CLASSUPLOAD_DATA || '/data');
const dist = path.resolve(here,'../dist');
const uploads = path.join(data,'uploads');
const trash = path.join(data,'trash');
const temp = path.join(data,'tmp');
const visibilityDir = path.join(data,'project-visibility');
const projectsDir=path.join(data,'projects');
for (const dir of [uploads,trash,temp,visibilityDir,projectsDir]) await fs.mkdir(dir,{recursive:true,mode:0o700});
const MiB = 1024*1024;
const maxTotal = Number(process.env.CLASSUPLOAD_MAX_BYTES || 10*1024**3);
const formats = {'image/jpeg': ['image',30*MiB], 'image/png':['image',30*MiB], 'image/webp':['image',30*MiB], 'image/gif':['image',30*MiB], 'video/mp4':['video',200*MiB], 'video/webm':['video',200*MiB], 'video/quicktime':['video',200*MiB]};
const safeId = /^[a-zA-Z0-9_-]{1,128}$/;
const safeSlug = /^[a-z0-9]{1,64}$/;
const cookieName = 'classupload_token';
const cookieAttrs = `Path=${base}/api; HttpOnly; Secure; SameSite=Strict`;
const fail = (code,message) => Object.assign(new Error(message),{code});
let keys = {}, keyExpiry = 0, keyPromise;
async function certificates() {
  if (Date.now() < keyExpiry) return keys;
  if (!keyPromise) keyPromise = (async () => {
    const r=await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',{signal:AbortSignal.timeout(10000)});
    if (!r.ok) throw fail(503,'Login verification service unavailable.');
    const obj=await r.json();
    const ttl=Number(r.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1] || 300);
    keys=obj; keyExpiry=Date.now()+1000*Math.min(ttl,21600); return keys;
  })().catch(()=>{throw fail(503,'Login verification service unavailable.');}).finally(()=>{keyPromise=null;});
  return keyPromise;
}
async function verify(token) {
  if (!token || token.length > 8192) throw fail(401,'Google sign-in required.');
  let h,p,sig,parts;
  try { parts=token.split('.'); if(parts.length!==3) throw Error(); h=JSON.parse(Buffer.from(parts[0],'base64url')); p=JSON.parse(Buffer.from(parts[1],'base64url')); sig=Buffer.from(parts[2],'base64url'); } catch {throw fail(401,'Invalid login token.');}
  const now=Math.floor(Date.now()/1000);
  if(h.alg!=='RS256'||typeof h.kid!=='string'||p.aud!==config.projectId||p.iss!==`https://securetoken.google.com/${config.projectId}`||!Number.isInteger(p.exp)||p.exp<=now||!Number.isInteger(p.iat)||p.iat>now+30||!Number.isInteger(p.auth_time)||p.auth_time>now+30||typeof p.sub!=='string'||!p.sub||p.sub.length>128||p.email_verified!==true||p.firebase?.sign_in_provider!=='google.com') throw fail(401,'Invalid or expired Google login.');
  const certs=await certificates();
  const key=Object.hasOwn(certs,h.kid)?certs[h.kid]:null;
  if(!key||!createVerify('RSA-SHA256').update(parts[0]+'.'+parts[1]).verify(key,sig)) throw fail(401,'Invalid login signature.');
  return {uid:p.sub,email:typeof p.email==='string'?p.email:'',name:String(p.name||p.email||'Google User').slice(0,120),photo:typeof p.picture==='string'&&p.picture.startsWith('https://')?p.picture.slice(0,1024):'',exp:p.exp};
}
function bearer(req) {return /^Bearer (\S+)$/.exec(req.headers.authorization||'')?.[1];}
function cookie(req) {return (req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1);}
function setSession(res, token,user) {res.setHeader('Set-Cookie',`${cookieName}=${token}; ${cookieAttrs}; Max-Age=${Math.max(0,user.exp-Math.floor(Date.now()/1000))}`);}
function json(res,code,obj){res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(obj));}
const isLecturer = user => !!user && !!process.env.CLASSUPLOAD_LECTURER_EMAIL && user.email.toLowerCase() === process.env.CLASSUPLOAD_LECTURER_EMAIL.toLowerCase();
// A server-owned catalog, with soft-deletion and migration of old submission slugs.
const projects=new Map();
const hiddenSlugs=new Set();
const listeners=new Set();
const covers=['project_kinetic_city_1796578120224.jpg','project_botanical_motion_1796578120916.jpg','project_paper_architecture_1796578121395.jpg','hero_ai_cinema_studio_1796578118310.jpg'].map(n=>base+'/src/assets/images/'+n);
const projectPath=slug=>path.join(projectsDir,slug+'.json');
const publicProject=p=>({slug:p.slug,title:p.title,description:p.description,coverUrl:p.coverUrl,createdAt:p.createdAt,createdByName:p.createdByName,hidden:hiddenSlugs.has(p.slug)});
const fallbackProject=(slug,createdAt=Date.now())=>({slug,title:slug,description:'',coverUrl:covers[0],createdAt,createdByName:'Lecturer',legacy:true});
let mutation=Promise.resolve();
function serialize(fn){const next=mutation.then(fn);mutation=next.catch(()=>{});return next;}
function broadcast(){for(const res of listeners){if(res.destroyed||!res.write('data: changed\n\n'))res.end();}}
function streamCatalog(req,res){
  if(listeners.size>=120)throw fail(503,'Live update capacity reached; retry shortly.');
  res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store, no-transform','X-Accel-Buffering':'no'});
  res.write('retry: 3000\ndata: changed\n\n');
  listeners.add(res);
  const ping=setInterval(()=>{if(res.destroyed||!res.write(': heartbeat\n\n'))res.end();},25000);
  res.on('close',()=>{clearInterval(ping);listeners.delete(res);});
}
async function persistProject(p){
  const scratch=path.join(projectsDir,'.'+randomUUID()+'.tmp');
  try{await fs.writeFile(scratch,JSON.stringify(p),{flag:'wx',mode:0o600});await fs.rename(scratch,projectPath(p.slug));projects.set(p.slug,p);}
  finally{await fs.unlink(scratch).catch(()=>{});}
}
function validateSlug(slug){if(!safeSlug.test(slug))throw fail(400,'Invalid project name.');}
function catalog(lecturer){return [...projects.values()].filter(p=>!p.deleted&&(lecturer||!hiddenSlugs.has(p.slug))).sort((a,b)=>b.createdAt-a.createdAt||a.slug.localeCompare(b.slug)).map(publicProject);}
function projectExists(slug){return projects.has(slug)&&!projects.get(slug).deleted;}
async function hiddenProject(slug){validateSlug(slug);return !projectExists(slug)||hiddenSlugs.has(slug);}
async function setHiddenProject(slug,hidden) {
  validateSlug(slug);
  if(!projectExists(slug))throw fail(404,'Project is unavailable.');
  const file=path.join(visibilityDir,slug);
  if(hidden){await fs.writeFile(file,'hidden',{mode:0o600});hiddenSlugs.add(slug);}
  else{await fs.unlink(file).catch(e=>{if(e.code!=='ENOENT')throw e;});hiddenSlugs.delete(slug);}
  broadcast();
}
async function assertVisible(slug,user) {
  if(!projectExists(slug)||(!isLecturer(user)&&hiddenSlugs.has(slug)))throw fail(404,'Project is unavailable.');
}
async function visibleItems(user) {
  const items=await listItems();
  return items.filter(item=>projectExists(item.projectId)&&(isLecturer(user)||!hiddenSlugs.has(item.projectId)));
}
async function readProjectBody(req){
  if(Number(req.headers['content-length'])>16384)throw fail(413,'Project data too large.');
  const chunks=[];let size=0;for await(const c of req){size+=c.length;if(size>16384)throw fail(413,'Project data too large.');chunks.push(c);}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw fail(400,'Invalid project data.');}
}
async function saveCatalogProject(slug,body,mode,user){
  validateSlug(slug);
  const old=projects.get(slug);
  if(mode==='import'&&old&&!old.legacy)return old.deleted?null:publicProject(old);
  if(mode==='create'&&old)throw fail(409,'Project URL already exists or was retired.');
  if(mode==='edit'&&(!old||old.deleted))throw fail(404,'Project not found.');
  if(!['create','edit','import'].includes(mode))throw fail(400,'Invalid project operation.');
  if(!body||typeof body.title!=='string'||!body.title.trim()||body.title.trim().length>120||typeof body.description!=='string'||body.description.length>500||typeof body.coverUrl!=='string')throw fail(400,'Invalid project details.');
  const createdAt=mode==='edit'?old.createdAt:mode==='import'&&Number.isSafeInteger(body.createdAt)&&body.createdAt>0&&body.createdAt<=Date.now()?body.createdAt:Date.now();
  const p={slug,title:body.title.trim(),description:body.description,coverUrl:covers.includes(body.coverUrl)?body.coverUrl:covers[0],createdAt,createdByName:mode==='edit'?old.createdByName:mode==='import'&&typeof body.createdByName==='string'?body.createdByName.slice(0,120):user.name};
  await persistProject(p);broadcast();return publicProject(p);
}
async function initializeCatalog(){
  for(const slug of await fs.readdir(visibilityDir)){if(safeSlug.test(slug))hiddenSlugs.add(slug);}
  for(const name of await fs.readdir(projectsDir)){if(!/^[a-z0-9]{1,64}\.json$/.test(name))continue;const p=JSON.parse(await fs.readFile(path.join(projectsDir,name),'utf8'));if(p.slug!==name.slice(0,-5))throw Error('Invalid project registry file');projects.set(p.slug,p);}
  const legacy=new Map();
  for(const item of await listItems()){if(safeSlug.test(item.projectId)&&!projects.has(item.projectId)){const earlier=legacy.get(item.projectId);legacy.set(item.projectId,Math.min(earlier??item.createdAt,item.createdAt));}}
  for(const slug of hiddenSlugs)if(!projects.has(slug)&&!legacy.has(slug))legacy.set(slug,Date.now());
  for(const [slug,createdAt] of legacy)await persistProject(fallbackProject(slug,createdAt));
}
async function readItem(id){if(!safeId.test(id))throw fail(404,'Submission not found.');try{return JSON.parse(await fs.readFile(path.join(uploads,id,'meta.json'),'utf8'));}catch(e){if(e.code==='ENOENT')throw fail(404,'Submission not found.');throw e;}}
async function listItems(){const dirs=await fs.readdir(uploads,{withFileTypes:true});const all=await Promise.all(dirs.filter(d=>d.isDirectory()&&safeId.test(d.name)).map(d=>readItem(d.name).catch(e=>{if(e.code===404)return null;throw e;})));return all.filter(Boolean).sort((a,b)=>b.createdAt-a.createdAt);}
function validSignature(m,b){
 if(m==='image/jpeg')return b.length>=3&&b.subarray(0,3).equals(Buffer.from([255,216,255]));
 if(m==='image/png')return b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 if(m==='image/gif')return ['GIF87a','GIF89a'].includes(b.toString('ascii',0,6));
 if(m==='image/webp')return b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP';
 if(m==='video/webm')return b.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3]));
 return b.length>=12&&b.toString('ascii',4,8)==='ftyp';
}
let activeUploads=0, reservedBytes=0;
async function usage(dir){let sum=0;for(const e of await fs.readdir(dir,{withFileTypes:true})){const p=path.join(dir,e.name); if(e.isDirectory())sum+=await usage(p);else if(e.isFile())sum+=(await fs.stat(p)).size;}return sum;}
async function upload(req,res,user){
 const mime=req.headers['content-type'];const fmt=Object.hasOwn(formats,mime)?formats[mime]:null;if(!fmt)throw fail(415,'Unsupported image or video format.');
 const size=Number(req.headers['content-length']);if(!Number.isSafeInteger(size)||size<1||size>fmt[1])throw fail(413,'File exceeds size limit or has no valid length.');
 let m;try{m=JSON.parse(Buffer.from(req.headers['x-upload-metadata']||'','base64').toString('utf8'));}catch{throw fail(400,'Invalid upload metadata.');}
 if(!m||typeof m.projectId!=='string'||!safeSlug.test(m.projectId)||typeof m.title!=='string'||!m.title.trim()||m.title.length>140||typeof m.description!=='string'||m.description.length>1000||typeof m.fileName!=='string'||!m.fileName||m.fileName.length>255||typeof m.uploadId!=='string'||!safeId.test(m.uploadId))throw fail(400,'Invalid upload details.');
 await assertVisible(m.projectId,user);
 if(activeUploads>=4)throw fail(429,'Server is busy; retry shortly.');
 activeUploads++;reservedBytes+=size;
 const id=randomUUID();const working=path.join(temp,id);
 try{
  if(await usage(data)+reservedBytes>maxTotal)throw fail(507,'Class storage limit reached.');
  const free=await fs.statfs(data);if(free.bavail*free.bsize<reservedBytes+256*MiB)throw fail(507,'Insufficient server storage.');
  await fs.mkdir(working,{mode:0o700});let count=0,head=Buffer.alloc(0);
  const limiter=new Transform({transform(chunk,_,cb){count+=chunk.length;if(count>size||count>fmt[1]){cb(fail(413,'File exceeds size limit.'));return;}if(head.length<32)head=Buffer.concat([head,chunk.subarray(0,32-head.length)]);cb(null,chunk);}});
  await pipeline(req,limiter,createWriteStream(path.join(working,'media'),{flags:'wx',mode:0o600}));
  if(count!==size||!validSignature(mime,head))throw fail(415,'File content does not match the selected media format.');
  const item={id,projectId:m.projectId,title:m.title.trim(),description:m.description,mediaType:fmt[0],mediaUrl:`${base}/api/media/${id}`,fileName:m.fileName,mimeType:mime,fileSize:count,uploaderUid:user.uid,uploaderName:user.name,uploaderPhotoUrl:user.photo,createdAt:Date.now(),source:'server'};
  await fs.writeFile(path.join(working,'meta.json'),JSON.stringify(item),{mode:0o600,flag:'wx'});
  await assertVisible(m.projectId,user);
  await fs.rename(working,path.join(uploads,id));json(res,201,item);
 }finally{activeUploads--;reservedBytes-=size;await fs.rm(working,{recursive:true,force:true}).catch(()=>{});}
}
async function streamMedia(req,res,id,user){
 const item=await readItem(id);await assertVisible(item.projectId,user);const file=path.join(uploads,id,'media');const {size}=await fs.stat(file);let start=0,end=size-1,status=200;
 const range=req.headers.range;
 if(range){const match=/^bytes=(\d*)-(\d*)$/.exec(range);if(!match||(!match[1]&&!match[2])){res.writeHead(416,{'Content-Range':`bytes */${size}`});return res.end();}if(!match[1])start=Math.max(0,size-Number(match[2]));else{start=Number(match[1]);if(match[2])end=Math.min(end,Number(match[2]));}if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=size){res.writeHead(416,{'Content-Range':`bytes */${size}`});return res.end();}status=206;}
 const headers={'Content-Type':item.mimeType,'Content-Length':end-start+1,'Accept-Ranges':'bytes','Cache-Control':'private, no-store','Content-Disposition':'inline'};if(status===206)headers['Content-Range']=`bytes ${start}-${end}/${size}`;res.writeHead(status,headers);if(req.method==='HEAD')return res.end();await pipeline(createReadStream(file,{start,end}),res);
}
const assetTypes={'.js':'application/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.ico':'image/x-icon'};
async function staticFile(req,res,pathname){
 if(!['GET','HEAD'].includes(req.method))throw fail(405,'Method not allowed.');
 const relative=pathname.slice(base.length);
 const isRoute=relative==='/'||/^\/(lecturer|student)(\/[a-zA-Z0-9]{1,64})?\/?$/.test(relative);
 if(!isRoute&&!/^\/(assets|src\/assets)\/[a-zA-Z0-9_./-]+$/.test(relative))throw fail(404,'Not found.');
 const file=isRoute?path.join(dist,'index.html'):path.resolve(dist,'.'+relative);
 if(!file.startsWith(dist+path.sep))throw fail(404,'Not found.');
 let st;try{st=await fs.stat(file);}catch{throw fail(404,'Not found.');}if(!st.isFile())throw fail(404,'Not found.');
 res.writeHead(200,{'Content-Type':assetTypes[path.extname(file)]||'application/octet-stream','Content-Length':st.size,'Cache-Control':isRoute?'no-store':'public, max-age=3600'});if(req.method==='HEAD')return res.end();await pipeline(createReadStream(file),res);
}
const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');res.setHeader('Content-Security-Policy',"object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
 try{
  const url=new URL(req.url,'http://localhost');const pathname=url.pathname;
  if(pathname===base){res.writeHead(308,{Location:base+'/'});return res.end();}
  if(pathname===base+'/health'&&req.method==='GET'){await fs.access(path.join(dist,'index.html'));await fs.access(data,constants.W_OK);return json(res,200,{ok:true});}
  if(!pathname.startsWith(base+'/'))throw fail(404,'Not found.');
  if(!pathname.startsWith(base+'/api/'))return await staticFile(req,res,pathname);
  const route=pathname.slice((base+'/api').length);
  if(req.headers['sec-fetch-site']==='cross-site')throw fail(403,'Cross-site request denied.');
  if(route==='/session'&&req.method==='DELETE'){res.setHeader('Set-Cookie',`${cookieName}=; ${cookieAttrs}; Max-Age=0`);return json(res,200,{ok:true});}
  if(route==='/project-events'&&req.method==='GET')return streamCatalog(req,res);
  if(route==='/projects'&&req.method==='GET'&&url.searchParams.get('scope')!=='lecturer')return json(res,200,catalog(false));
  if(route==='/project-visibility'&&req.method==='GET'){
    const slugs=[...new Set(url.searchParams.getAll('slug'))];
    if(slugs.length>100||slugs.some(s=>!safeSlug.test(s)))throw fail(400,'Invalid project names.');
    const states=await Promise.all(slugs.map(async slug=>[slug,await hiddenProject(slug)]));
    return json(res,200,Object.fromEntries(states));
  }
  if(route.startsWith('/media/')&&['GET','HEAD'].includes(req.method)){const user=await verify(cookie(req));return await streamMedia(req,res,route.slice(7),user);}
  const t=bearer(req);const user=await verify(t);setSession(res,t,user);
  if(route==='/projects'&&req.method==='GET'){
    if(!isLecturer(user))throw fail(403,'Lecturer account required.');
    return json(res,200,catalog(true));
  }
  if(route.startsWith('/projects/')&&['PUT','DELETE'].includes(req.method)){
    if(!isLecturer(user))throw fail(403,'Lecturer account required.');
    const slug=route.slice('/projects/'.length);validateSlug(slug);
    if(req.method==='PUT'){
      const body=await readProjectBody(req);
      return json(res,200,await serialize(()=>saveCatalogProject(slug,body,url.searchParams.get('mode'),user)));
    }
    return await serialize(async()=>{
      const old=projects.get(slug);if(!old||old.deleted)throw fail(404,'Project not found.');
      await persistProject({...old,legacy:false,deleted:true});broadcast();return json(res,200,{ok:true});
    });
  }
  if(route.startsWith('/project-visibility/')&&req.method==='PUT'){
    if(!isLecturer(user))throw fail(403,'Lecturer account required.');
    const slug=route.slice('/project-visibility/'.length),hidden=url.searchParams.get('hidden');
    if(!['true','false'].includes(hidden))throw fail(400,'Invalid visibility state.');
    await serialize(()=>setHiddenProject(slug,hidden==='true'));return json(res,200,{slug,hidden:hidden==='true'});
  }
  if(route==='/uploads'&&req.method==='GET')return json(res,200,await visibleItems(user));
  if(route==='/uploads'&&req.method==='POST')return await upload(req,res,user);
  if(route.startsWith('/uploads/')&&req.method==='DELETE'){
    const id=route.slice(9),item=await readItem(id);
    await assertVisible(item.projectId,user);
    // Preserve original lecturer account and owner rule; verified token claims only.
    if(user.uid!==item.uploaderUid&&user.email!==process.env.CLASSUPLOAD_LECTURER_EMAIL)throw fail(403,'Only the uploader or lecturer can remove this submission.');
    await fs.rename(path.join(uploads,id),path.join(trash,id));return json(res,200,{ok:true});
  }
  throw fail(404,'Not found.');
 }catch(e){if(res.headersSent){res.destroy();return;}const status=typeof e.code==='number'?e.code:500;if(status===500)console.error('classupload request failed:',e.code||e.name);json(res,status,status===500?{error:'Server error.'}:{error:e.message});}
});
server.requestTimeout=16*60*1000;server.headersTimeout=30000;await initializeCatalog();
server.listen(Number(process.env.PORT||3000),'0.0.0.0');

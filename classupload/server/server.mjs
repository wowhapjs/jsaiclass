import http from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const runFile=promisify(execFile);
import { createVerify, randomUUID, createHash } from 'node:crypto';
import { promises as fs, constants, createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { createDeflateRaw } from 'node:zlib';
import { once } from 'node:events';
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
const votesDir=path.join(data,'recommendations');
// Index existing atomic vote files once; keep the index in sync after successful writes.
const voteRecords=new Map();
for (const dir of [uploads,trash,temp,visibilityDir,projectsDir,votesDir]) await fs.mkdir(dir,{recursive:true,mode:0o700});
const MiB = 1024*1024;
const maxTotal = Number(process.env.CLASSUPLOAD_MAX_BYTES || 10*1024**3);
const formats = {'image/jpeg': ['image',30*MiB], 'image/png':['image',30*MiB], 'image/webp':['image',30*MiB], 'image/gif':['image',30*MiB], 'video/mp4':['video',200*MiB], 'video/webm':['video',200*MiB], 'video/quicktime':['video',200*MiB], 'audio/mpeg':['audio',50*MiB], 'application/pdf':['pdf',50*MiB], 'text/plain':['text',80*1024]};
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
const submissionIndex=new Map();
const previews=new Map();
const previewQueue=new Set();
let previewWorker=false;
const covers=['project_kinetic_city_1796578120224.jpg','project_botanical_motion_1796578120916.jpg','project_paper_architecture_1796578121395.jpg','hero_ai_cinema_studio_1796578118310.jpg'].map(n=>base+'/src/assets/images/'+n);
const projectPath=slug=>path.join(projectsDir,slug+'.json');
const publicProject=p=>{
  const preview=previews.get(p.slug);
  return {slug:p.slug,title:p.title,description:p.description,coverUrl:p.coverUrl,createdAt:p.createdAt,createdByName:p.createdByName,hidden:hiddenSlugs.has(p.slug),
    thumbnailUrl:preview?.ready?`${base}/api/project-thumbnail/${p.slug}/${preview.id}`:null,
    thumbnailMediaType:preview?.mediaType??null};
};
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
function voteFile(slug,uid){
  validateSlug(slug);
  return path.join(votesDir,slug+'-'+createHash('sha256').update(uid).digest('hex')+'.json');
}
async function initializeVotes(){
  for(const entry of await fs.readdir(votesDir,{withFileTypes:true})){
    if(!entry.isFile()||!/^([a-z0-9]{1,64})-[a-f0-9]{64}\.json$/.test(entry.name))continue;
    const record=JSON.parse(await fs.readFile(path.join(votesDir,entry.name),'utf8'));
    if(typeof record.submissionId!=='string'||!safeId.test(record.submissionId))throw Error('Invalid recommendation record');
    voteRecords.set(entry.name,record.submissionId);
  }
}
function readVote(slug,user){
  const id=voteRecords.get(path.basename(voteFile(slug,user.uid)));
  const item=submissionIndex.get(id);
  return item&&item.projectId===slug&&item.uploaderUid!==user.uid?id:null;
}
function recommendationCounts(){
  const counts=new Map();
  for(const [key,id] of voteRecords){
    const slug=key.slice(0,key.indexOf('-'));
    const item=submissionIndex.get(id);
    // Deleted and moved works must not carry votes from a different project.
    if(!item||item.projectId!==slug||!projectExists(slug))continue;
    if(key===path.basename(voteFile(slug,item.uploaderUid)))continue;
    counts.set(id,(counts.get(id)||0)+1);
  }
  return counts;
}
async function setVote(slug,user,id){
  await assertVisible(slug,user);
  if(id!==null){
    if(typeof id!=='string'||!safeId.test(id))throw fail(400,'Invalid recommendation.');
    const item=submissionIndex.get(id);
    if(!item||item.projectId!==slug)throw fail(404,'Submission is not in this project.');
    if(item.uploaderUid===user.uid)throw fail(403,'Choose another student’s work.');
  }
  const dest=voteFile(slug,user.uid);
  if(id===null){await fs.unlink(dest).catch(e=>{if(e.code!=='ENOENT')throw e;});}
  else{
    const scratch=path.join(votesDir,'.'+randomUUID()+'.tmp');
    try{await fs.writeFile(scratch,JSON.stringify({submissionId:id}),{flag:'wx',mode:0o600});await fs.rename(scratch,dest);}
    finally{await fs.unlink(scratch).catch(()=>{});}
  }
  const key=path.basename(dest);
  if(id===null)voteRecords.delete(key);else voteRecords.set(key,id);
  broadcast();
  return {submissionId:id};
}
async function visibleItems(user) {
  const items=(await listItems()).filter(item=>projectExists(item.projectId)&&(isLecturer(user)||!hiddenSlugs.has(item.projectId)));
  const selected=new Map([...new Set(items.map(i=>i.projectId))].map(slug=>[slug,readVote(slug,user)]));
  // Totals are lecturer-only; never expose who voted for whom.
  const counts=isLecturer(user)?recommendationCounts():null;
  return items.map(item=>({...item,recommendedByMe:selected.get(item.projectId)===item.id,...(counts?{recommendationCount:counts.get(item.id)||0}:{})}));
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
// Only one bounded FFmpeg process runs at a time. Derived JPEGs contain no source metadata.
const inputFormats={'image/jpeg':'jpeg_pipe','image/png':'png_pipe','image/webp':'webp_pipe','image/gif':'gif','video/mp4':'mov','video/quicktime':'mov','video/webm':'matroska','audio/mpeg':'mp3','application/pdf':'pdf'};
const thumbFile=id=>path.join(uploads,id,'thumbnail-v1.jpg');
function latestSubmission(slug){
  let newest=null;
  for(const item of submissionIndex.values()){
    if(item.projectId!==slug||!Object.hasOwn(inputFormats,item.mimeType))continue;
    if(!newest||item.createdAt>newest.createdAt||(item.createdAt===newest.createdAt&&item.id>newest.id))newest=item;
  }
  return newest;
}
async function hasThumbnail(id){
  try{const st=await fs.stat(thumbFile(id));return st.isFile()&&st.size>0&&st.size<=512*1024;}
  catch(e){if(e.code==='ENOENT')return false;throw e;}
}
// PDF parsing/rasterization is isolated to one bounded Poppler subprocess at a time.
let pdfJobs=Promise.resolve();
function runPdf(program,args,options={}){
  const job=pdfJobs.then(()=>runFile('/bin/sh',['-c','ulimit -v 262144 && ulimit -t 15 && exec "$@"','pdf-worker',program,...args],{timeout:20000,killSignal:'SIGKILL',maxBuffer:512*1024,env:{...process.env,LC_ALL:'C'},...options}));
  pdfJobs=job.then(()=>{},()=>{});
  return job;
}
async function validatePdf(file){
  try{
    const {stdout}=await runPdf('pdfinfo',[file],{maxBuffer:32768});
    const pages=Number(/^Pages:\s+(\d+)/m.exec(stdout)?.[1]);
    if(!Number.isSafeInteger(pages)||pages<1||!/^Encrypted:\s+no\b/m.test(stdout))throw Error('Encrypted or invalid PDF');
  }catch{throw fail(415,'Invalid, unreadable or password-protected PDF.');}
}
async function renderPdfCover(file,dest){
  const {stdout}=await runPdf('pdftoppm',['-f','1','-l','1','-singlefile','-scale-to','640','-jpeg','-jpegopt','quality=80','-q',file],{encoding:'buffer'});
  if(stdout.length<4||stdout.length>512*1024||!stdout.subarray(0,3).equals(Buffer.from([255,216,255])))throw Error('Invalid PDF preview');
  await fs.writeFile(dest,stdout,{flag:'wx',mode:0o600});
}
async function generateThumbnail(item){
  const scratch=path.join(temp,randomUUID()+'.jpg');
  try{
    if(await hasThumbnail(item.id))return true;
    const fmt=inputFormats[item.mimeType];
    if(!fmt)return false;
    if(item.mediaType==='pdf')await renderPdfCover(path.join(uploads,item.id,'media'),scratch);
    else{
    const audio=item.mediaType==='audio';
    const args=['-nostdin','-hide_banner','-loglevel','error','-max_alloc','67108864','-threads','1','-filter_threads','1','-filter_complex_threads','1','-protocol_whitelist','file','-probesize','5000000','-analyzeduration','5000000','-f',fmt,...(audio?['-t','8']:[]),'-i',path.join(uploads,item.id,'media'),...(audio?['-filter_complex','[0:a:0]showwavespic=s=640x360:colors=0x60A5FA[v]','-map','[v]']:['-map','0:v:0','-vf','scale=640:360:force_original_aspect_ratio=decrease:force_divisible_by=2']),'-an','-sn','-dn','-frames:v','1','-map_metadata','-1','-threads','1','-c:v','mjpeg','-q:v','5','-fs','524288','-f','image2','-update','1',scratch];
    // No shell, networking or arbitrary format autodetection; time and memory per allocation are bounded.
    await runFile('ffmpeg',args,{timeout:20000,killSignal:'SIGKILL',maxBuffer:32768});
    }
    const st=await fs.stat(scratch);
    if(st.size<4||st.size>512*1024)return false;
    const header=await fs.open(scratch,'r');
    try{const b=Buffer.alloc(3);await header.read(b);if(!b.equals(Buffer.from([255,216,255])))return false;}finally{await header.close();}
    if(!submissionIndex.has(item.id))return false;
    await fs.rename(scratch,thumbFile(item.id));return true;
  }catch(e){console.warn('classupload thumbnail unavailable:',item.id,e.code||e.name);return false;}
  finally{await fs.unlink(scratch).catch(()=>{});}
}
function refreshPreview(slug){
  const item=projectExists(slug)?latestSubmission(slug):null;
  const prev=previews.get(slug);
  if(!item){if(prev){previews.delete(slug);broadcast();}return;}
  if(prev?.id===item.id)return;
  previews.set(slug,{id:item.id,mediaType:item.mediaType,ready:false});
  previewQueue.add(slug);broadcast();void processPreviews();
}
async function processPreviews(){
  if(previewWorker)return;
  previewWorker=true;
  try{
    while(previewQueue.size){
      const slug=previewQueue.values().next().value;previewQueue.delete(slug);
      const selected=previews.get(slug),item=selected&&submissionIndex.get(selected.id);
      if(!item||selected.ready)continue;
      const ready=await generateThumbnail(item);
      if(previews.get(slug)?.id===item.id&&projectExists(slug)){
        previews.set(slug,{...selected,ready});broadcast();
      }
    }
  }finally{previewWorker=false;if(previewQueue.size)void processPreviews();}
}
async function streamThumbnail(req,res,slug,id){
  if(!safeSlug.test(slug)||!safeId.test(id)||!projectExists(slug))throw fail(404,'Thumbnail not found.');
  if(hiddenSlugs.has(slug)){
    const token=cookie(req);
    if(!token)throw fail(404,'Thumbnail not found.');
    const user=await verify(token);
    if(!isLecturer(user))throw fail(404,'Thumbnail not found.');
  }
  // Public projects expose ONLY their current derived preview, never full original media.
  const selected=previews.get(slug);
  if(!selected?.ready||selected.id!==id||!submissionIndex.has(id))throw fail(404,'Thumbnail not found.');
  const file=thumbFile(id);let st;
  try{st=await fs.stat(file);}catch(e){if(e.code==='ENOENT')throw fail(404,'Thumbnail not found.');throw e;}
  if(!st.isFile()||st.size>512*1024)throw fail(404,'Thumbnail not found.');
  res.writeHead(200,{'Content-Type':'image/jpeg','Content-Length':st.size,'Cache-Control':'private, no-store','Content-Disposition':'inline'});
  if(req.method==='HEAD')return res.end();
  await pipeline(createReadStream(file),res);
}
async function initializeCatalog(){
  for(const slug of await fs.readdir(visibilityDir)){if(safeSlug.test(slug))hiddenSlugs.add(slug);}
  for(const name of await fs.readdir(projectsDir)){if(!/^[a-z0-9]{1,64}\.json$/.test(name))continue;const p=JSON.parse(await fs.readFile(path.join(projectsDir,name),'utf8'));if(p.slug!==name.slice(0,-5))throw Error('Invalid project registry file');projects.set(p.slug,p);}
  const legacy=new Map();
  for(const item of await listItems()){
    if(safeId.test(item.id)&&safeSlug.test(item.projectId))submissionIndex.set(item.id,item);
    if(safeSlug.test(item.projectId)&&!projects.has(item.projectId)){const earlier=legacy.get(item.projectId);legacy.set(item.projectId,Math.min(earlier??item.createdAt,item.createdAt));}
  }
  for(const slug of hiddenSlugs)if(!projects.has(slug)&&!legacy.has(slug))legacy.set(slug,Date.now());
  for(const [slug,createdAt] of legacy)await persistProject(fallbackProject(slug,createdAt));
  for(const slug of projects.keys())refreshPreview(slug);
}
async function readItem(id){if(!safeId.test(id))throw fail(404,'Submission not found.');try{return JSON.parse(await fs.readFile(path.join(uploads,id,'meta.json'),'utf8'));}catch(e){if(e.code==='ENOENT')throw fail(404,'Submission not found.');throw e;}}
async function listItems(){const dirs=await fs.readdir(uploads,{withFileTypes:true});const all=await Promise.all(dirs.filter(d=>d.isDirectory()&&safeId.test(d.name)).map(d=>readItem(d.name).catch(e=>{if(e.code===404)return null;throw e;})));return all.filter(Boolean).sort((a,b)=>b.createdAt-a.createdAt);}
function validSignature(m,b){
 if(m==='text/plain')return true; // Validate the entire UTF-8 body below.
 if(m==='application/pdf')return /^%PDF-(?:1\.[0-7]|2\.0)/.test(b.toString('ascii',0,8));
 if(m==='audio/mpeg')return b.length>=4&&(b.toString('ascii',0,3)==='ID3'||(b[0]===255&&(b[1]&0xe0)===0xe0&&(b[1]&0x06)===0x02));
 if(m==='image/jpeg')return b.length>=3&&b.subarray(0,3).equals(Buffer.from([255,216,255]));
 if(m==='image/png')return b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 if(m==='image/gif')return ['GIF87a','GIF89a'].includes(b.toString('ascii',0,6));
 if(m==='image/webp')return b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP';
 if(m==='video/webm')return b.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3]));
 return b.length>=12&&b.toString('ascii',4,8)==='ftyp';
}
async function validateMp3(file){
  try{
    const {stdout}=await runFile('ffprobe',['-v','error','-max_alloc','67108864','-protocol_whitelist','file','-probesize','5000000','-analyzeduration','5000000','-f','mp3','-show_entries','stream=codec_name,codec_type','-of','json',file],{timeout:15000,killSignal:'SIGKILL',maxBuffer:16384});
    const info=JSON.parse(stdout);
    if(!info.streams?.some(s=>s.codec_name==='mp3'&&s.codec_type==='audio'))throw Error('Not MP3');
    await runFile('ffmpeg',['-nostdin','-v','error','-xerror','-max_alloc','67108864','-threads','1','-protocol_whitelist','file','-f','mp3','-i',file,'-map','0:a:0','-t','1','-f','null','-'],{timeout:15000,killSignal:'SIGKILL',maxBuffer:16384});
  }catch{throw fail(415,'Invalid or unreadable MP3 audio file.');}
}
let activeUploads=0, reservedBytes=0;
async function usage(dir){let sum=0;for(const e of await fs.readdir(dir,{withFileTypes:true})){const p=path.join(dir,e.name); if(e.isDirectory())sum+=await usage(p);else if(e.isFile())sum+=(await fs.stat(p)).size;}return sum;}
async function upload(req,res,user){
 const mime=req.headers['content-type'];const fmt=Object.hasOwn(formats,mime)?formats[mime]:null;if(!fmt)throw fail(415,'Unsupported image, video, MP3, PDF or text format.');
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
  if(mime==='text/plain'){
    let body;
    try{body=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await fs.readFile(path.join(working,'media')));}
    catch{throw fail(415,'Text must be valid UTF-8.');}
    if(!body.trim()||body.includes('\0')||body.length>20000)throw fail(400,'Enter 1–20,000 characters of plain text.');
  }
  if(mime==='audio/mpeg')await validateMp3(path.join(working,'media'));
  if(mime==='application/pdf'){
    const file=path.join(working,'media');await validatePdf(file);
    // A failed cover does not discard a valid document. The viewer keeps Open/Save available.
    try{await renderPdfCover(file,path.join(working,'thumbnail-v1.jpg'));}catch(e){console.warn('PDF preview unavailable:',e.code||e.name);}
  }
  const item={id,projectId:m.projectId,title:m.title.trim(),description:m.description,mediaType:fmt[0],mediaUrl:`${base}/api/media/${id}`,fileName:m.fileName,mimeType:mime,fileSize:count,uploaderUid:user.uid,uploaderName:user.name,uploaderPhotoUrl:user.photo,createdAt:Date.now(),source:'server'};
  await fs.writeFile(path.join(working,'meta.json'),JSON.stringify(item),{mode:0o600,flag:'wx'});
  await serialize(async()=>{await assertVisible(m.projectId,user);await fs.rename(working,path.join(uploads,id));submissionIndex.set(id,item);refreshPreview(item.projectId);broadcast();});json(res,201,item);
 }finally{activeUploads--;reservedBytes-=size;await fs.rm(working,{recursive:true,force:true}).catch(()=>{});}
}
// Relocate metadata atomically, retaining the original media ID, author and timestamps.
async function moveSubmission(id,from,to){
  if(!safeId.test(id)||!safeSlug.test(from)||!safeSlug.test(to)||from===to)throw fail(400,'Choose a different valid project.');
  if(!projectExists(to)||!projectExists(from))throw fail(404,'Project not found.');
  const item=await readItem(id);
  if(item.projectId!==from)throw fail(409,'This submission has already moved. Refresh and try again.');
  const moved={...item,projectId:to};
  const scratch=path.join(uploads,id,'.'+randomUUID()+'.tmp');
  try{await fs.writeFile(scratch,JSON.stringify(moved),{flag:'wx',mode:0o600});await fs.rename(scratch,path.join(uploads,id,'meta.json'));}
  finally{await fs.unlink(scratch).catch(()=>{});}
  submissionIndex.set(id,moved);
  refreshPreview(from);refreshPreview(to);broadcast();
  return moved;
}
// Stream a standard UTF-8 ZIP, with ZIP64 central offsets/counts for large classes.
// Original media bytes are deflated on the fly. No archive is staged on disk.
const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0);return c>>>0;});
const archiveExt={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','video/mp4':'mp4','video/webm':'webm','video/quicktime':'mov','audio/mpeg':'mp3','application/pdf':'pdf','text/plain':'txt'};
function cleanArchiveName(value,fallback,limit=55){
  const clean=String(value||'').normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu,'_').replace(/\s+/gu,' ').trim().replace(/^[. ]+|[. ]+$/gu,'');
  let result=Array.from(clean).slice(0,limit).join('').replace(/[. ]+$/u,'')||fallback;
  if(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(result))result='_'+result;
  return result;
}
function contentDisposition(name){
  return "attachment; filename=\"project.zip\"; filename*=UTF-8''"+encodeURIComponent(name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
}
let activeArchives=0;
function snapshotArchive(slug){
  validateSlug(slug);
  const project=projects.get(slug);
  if(!project||project.deleted)throw fail(404,'Project not found.');
  const items=[...submissionIndex.values()].filter(x=>x.projectId===slug).sort((a,b)=>a.createdAt-b.createdAt||a.id.localeCompare(b.id));
  if(!items.length)throw fail(409,'There are no files to save.');
  if(items.length>100000)throw fail(413,'Too many files in this project.');
  const title=cleanArchiveName(project.title,slug);
  const counts=new Map();
  const entries=items.map(item=>{
    if(!safeId.test(item.id)||!Object.hasOwn(archiveExt,item.mimeType))throw fail(409,'A submission has invalid file metadata.');
    const name=cleanArchiveName(item.uploaderName,'Student');
    const key=name.toLocaleLowerCase('en-US');
    const n=(counts.get(key)||0)+1;counts.set(key,n);
    const originalExt=path.extname(item.fileName||'').toLowerCase();
    const ext=item.mimeType==='image/jpeg'&&originalExt==='.jpeg'?'jpeg':archiveExt[item.mimeType];
    return {id:item.id,name:Buffer.from(title+'_'+name+'_'+String(n).padStart(2,'0')+'.'+ext,'utf8'),createdAt:item.createdAt};
  });
  return {filename:title+'.zip',entries};
}
async function openArchiveSource(id){
  // A concurrent soft-delete can move the directory; IDs never change or get reused.
  try{return await fs.open(path.join(uploads,id,'media'),'r');}
  catch(e){if(e.code!=='ENOENT')throw e;return await fs.open(path.join(trash,id,'media'),'r');}
}
async function streamArchive(req,res,slug){
  if(activeArchives>=2)throw fail(429,'The server is preparing other ZIP downloads. Try again shortly.');
  const snapshot=await serialize(()=>snapshotArchive(slug));
  if(activeArchives>=2)throw fail(429,'The server is preparing other ZIP downloads. Try again shortly.');
  activeArchives++;
  let offset=0;
  const central=[];
  const abort=new AbortController();
  const cancel=()=>abort.abort();
  res.on('close',cancel);
  const check=()=>{if(abort.signal.aborted||res.destroyed)throw Error('Download disconnected.');};
  async function write(buf){check();offset+=buf.length;if(!res.write(buf))await once(res,'drain',{signal:abort.signal});}
  const u16=(b,o,v)=>b.writeUInt16LE(v,o),u32=(b,o,v)=>b.writeUInt32LE(v>>>0,o),u64=(b,o,v)=>b.writeBigUInt64LE(BigInt(v),o);
  const max32=0xffffffff;
  try{
    res.writeHead(200,{'Content-Type':'application/zip','Content-Disposition':contentDisposition(snapshot.filename),'Cache-Control':'private, no-store','X-Accel-Buffering':'no'});
    for(const entry of snapshot.entries){
      check();const file=await openArchiveSource(entry.id);
      try{
        const size=(await file.stat()).size;
        if(size>200*MiB||size<1)throw Error('Invalid archive source size.');
        const start=offset;
        const d=new Date(entry.createdAt),year=Math.max(1980,Math.min(2107,d.getUTCFullYear()||1980));
        const date=((year-1980)<<9)|((d.getUTCMonth()+1)<<5)|d.getUTCDate(),time=(d.getUTCHours()<<11)|(d.getUTCMinutes()<<5)|Math.floor(d.getUTCSeconds()/2);
        const header=Buffer.alloc(30);u32(header,0,0x04034b50);u16(header,4,20);u16(header,6,0x0808);u16(header,8,8);u16(header,10,time);u16(header,12,date);u16(header,26,entry.name.length);
        await write(header);await write(entry.name);
        let crc=0xffffffff,raw=0,packed=0;
        const counter=new Transform({transform(chunk,_,cb){raw+=chunk.length;for(const byte of chunk)crc=crcTable[(crc^byte)&255]^(crc>>>8);cb(null,chunk);}});
        const deflate=createDeflateRaw({level:1});
        const consume=async function*(source){for await(const chunk of source){check();packed+=chunk.length;await write(chunk);}};
        await pipeline(file.createReadStream({autoClose:false}),counter,deflate,consume,{signal:abort.signal});
        if(raw!==size||packed>=max32)throw Error('Archive source changed.');
        crc=(crc^0xffffffff)>>>0;
        const descriptor=Buffer.alloc(16);u32(descriptor,0,0x08074b50);u32(descriptor,4,crc);u32(descriptor,8,packed);u32(descriptor,12,raw);await write(descriptor);
        const large=start>=max32;
        const c=Buffer.alloc(46);u32(c,0,0x02014b50);u16(c,4,45);u16(c,6,large?45:20);u16(c,8,0x0808);u16(c,10,8);u16(c,12,time);u16(c,14,date);u32(c,16,crc);u32(c,20,packed);u32(c,24,raw);u16(c,28,entry.name.length);u16(c,30,large?12:0);u32(c,42,large?max32:start);
        const extra=large?Buffer.alloc(12):Buffer.alloc(0);if(large){u16(extra,0,1);u16(extra,2,8);u64(extra,4,start);}
        central.push(c,entry.name,extra);
      }finally{await file.close().catch(()=>{});}
    }
    const cdStart=offset;for(const b of central)await write(b);const cdSize=offset-cdStart,count=snapshot.entries.length;
    if(cdStart>=max32||cdSize>=max32||count>=65535){
      const at=offset,z=Buffer.alloc(56);u32(z,0,0x06064b50);u64(z,4,44);u16(z,12,45);u16(z,14,45);u64(z,24,count);u64(z,32,count);u64(z,40,cdSize);u64(z,48,cdStart);await write(z);
      const loc=Buffer.alloc(20);u32(loc,0,0x07064b50);u64(loc,8,at);u32(loc,16,1);await write(loc);
    }
    const end=Buffer.alloc(22);u32(end,0,0x06054b50);u16(end,8,Math.min(count,65535));u16(end,10,Math.min(count,65535));u32(end,12,Math.min(cdSize,max32));u32(end,16,Math.min(cdStart,max32));await write(end);res.end();
  }finally{res.off('close',cancel);activeArchives--;}
}
async function streamMedia(req,res,id,user,query){
 const item=await readItem(id);await assertVisible(item.projectId,user);
 if(query.get('preview')==='1'){
   if(item.mimeType!=='application/pdf')throw fail(404,'Preview not found.');
   if(!await hasThumbnail(id))throw fail(404,'Preview not found.');
   const cover=thumbFile(id),st=await fs.stat(cover);
   res.writeHead(200,{'Content-Type':'image/jpeg','Content-Length':st.size,'Cache-Control':'private, no-store','Content-Disposition':'inline'});
   if(req.method==='HEAD')return res.end();return await pipeline(createReadStream(cover),res);
 }
 const file=path.join(uploads,id,'media');const {size}=await fs.stat(file);let start=0,end=size-1,status=200;
 const range=req.headers.range;
 if(range){const match=/^bytes=(\d*)-(\d*)$/.exec(range);if(!match||(!match[1]&&!match[2])){res.writeHead(416,{'Content-Range':`bytes */${size}`});return res.end();}if(!match[1])start=Math.max(0,size-Number(match[2]));else{start=Number(match[1]);if(match[2])end=Math.min(end,Number(match[2]));}if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=size){res.writeHead(416,{'Content-Range':`bytes */${size}`});return res.end();}status=206;}
 const headers={'Content-Type':item.mimeType,'Content-Length':end-start+1,'Accept-Ranges':'bytes','Cache-Control':'private, no-store','Content-Disposition':'inline'};
 if(item.mimeType==='text/plain'){
   headers['Content-Type']='text/plain; charset=utf-8';
   headers['Content-Security-Policy']="default-src 'none'; frame-ancestors 'none'";
 }
 if(item.mimeType==='application/pdf'){
   const name=cleanArchiveName(item.fileName.replace(/\.pdf$/i,''),'document')+'.pdf';
   const disposition=query.get('download')==='1'?'attachment':'inline';
   headers['Content-Disposition']=disposition+"; filename=\"document.pdf\"; filename*=UTF-8''"+encodeURIComponent(name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
   headers['Content-Security-Policy']="default-src 'none'; script-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
 }
 if(status===206)headers['Content-Range']=`bytes ${start}-${end}/${size}`;res.writeHead(status,headers);if(req.method==='HEAD')return res.end();await pipeline(createReadStream(file,{start,end}),res);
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
  if(route.startsWith('/project-thumbnail/')&&['GET','HEAD'].includes(req.method)){
    const parts=route.slice('/project-thumbnail/'.length).split('/');
    if(parts.length!==2)throw fail(404,'Thumbnail not found.');
    return await streamThumbnail(req,res,parts[0],parts[1]);
  }
  if(route==='/project-events'&&req.method==='GET')return streamCatalog(req,res);
  if(route==='/projects'&&req.method==='GET'&&url.searchParams.get('scope')!=='lecturer')return json(res,200,catalog(false));
  if(route==='/project-visibility'&&req.method==='GET'){
    const slugs=[...new Set(url.searchParams.getAll('slug'))];
    if(slugs.length>100||slugs.some(s=>!safeSlug.test(s)))throw fail(400,'Invalid project names.');
    const states=await Promise.all(slugs.map(async slug=>[slug,await hiddenProject(slug)]));
    return json(res,200,Object.fromEntries(states));
  }
  if(route.startsWith('/project-archives/')&&req.method==='GET'){
    const user=await verify(cookie(req));if(!isLecturer(user))throw fail(403,'Lecturer account required.');
    return await streamArchive(req,res,route.slice('/project-archives/'.length));
  }
  if(route.startsWith('/media/')&&['GET','HEAD'].includes(req.method)){const user=await verify(cookie(req));return await streamMedia(req,res,route.slice(7),user,url.searchParams);}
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
      await persistProject({...old,legacy:false,deleted:true});refreshPreview(slug);broadcast();return json(res,200,{ok:true});
    });
  }
  if(route.startsWith('/project-visibility/')&&req.method==='PUT'){
    if(!isLecturer(user))throw fail(403,'Lecturer account required.');
    const slug=route.slice('/project-visibility/'.length),hidden=url.searchParams.get('hidden');
    if(!['true','false'].includes(hidden))throw fail(400,'Invalid visibility state.');
    await serialize(()=>setHiddenProject(slug,hidden==='true'));return json(res,200,{slug,hidden:hidden==='true'});
  }
  if(route.startsWith('/project-archives/')&&req.method==='POST'){
    if(!isLecturer(user))throw fail(403,'Lecturer account required.');
    if(activeArchives>=2)throw fail(429,'The server is preparing other ZIP downloads. Try again shortly.');
    const snapshot=await serialize(()=>snapshotArchive(route.slice('/project-archives/'.length)));
    return json(res,200,{filename:snapshot.filename,count:snapshot.entries.length});
  }
  if(route.startsWith('/uploads/')&&route.endsWith('/move')&&req.method==='PUT'){
    if(!isLecturer(user))throw fail(403,'Lecturer account required.');
    const id=route.slice('/uploads/'.length,-'/move'.length);
    const body=await readProjectBody(req);
    if(!body||typeof body.from!=='string'||typeof body.to!=='string')throw fail(400,'Choose a destination project.');
    return json(res,200,await serialize(()=>moveSubmission(id,body.from,body.to)));
  }
  if(route.startsWith('/recommendations/')&&req.method==='PUT'){
    const slug=route.slice('/recommendations/'.length);validateSlug(slug);
    const body=await readProjectBody(req);
    if(!body||!Object.hasOwn(body,'submissionId'))throw fail(400,'Choose a recommendation.');
    return json(res,200,await serialize(()=>setVote(slug,user,body.submissionId)));
  }
  if(route==='/uploads'&&req.method==='GET')return json(res,200,await visibleItems(user));
  if(route==='/uploads'&&req.method==='POST')return await upload(req,res,user);
  if(route.startsWith('/uploads/')&&req.method==='DELETE'){
    return await serialize(async()=>{
    const id=route.slice(9),item=await readItem(id);
    await assertVisible(item.projectId,user);
    // Preserve original lecturer account and owner rule; verified token claims only.
    if(user.uid!==item.uploaderUid&&user.email!==process.env.CLASSUPLOAD_LECTURER_EMAIL)throw fail(403,'Only the uploader or lecturer can remove this submission.');
    await fs.rename(path.join(uploads,id),path.join(trash,id));submissionIndex.delete(id);refreshPreview(item.projectId);broadcast();return json(res,200,{ok:true});
    });
  }
  throw fail(404,'Not found.');
 }catch(e){if(res.headersSent){res.destroy();return;}const status=typeof e.code==='number'?e.code:500;if(status===500)console.error('classupload request failed:',e.code||e.name);json(res,status,status===500?{error:'Server error.'}:{error:e.message});}
});
server.requestTimeout=16*60*1000;server.headersTimeout=30000;await initializeCatalog();await initializeVotes();
server.listen(Number(process.env.PORT||3000),'0.0.0.0');

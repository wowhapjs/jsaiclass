// Isolated test: temporary synthetic RSA identity, never production credentials.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {promises as fs} from 'node:fs';
import {spawn,execFileSync} from 'node:child_process';
import {inflateRawSync} from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
const project=JSON.parse(await fs.readFile(path.join(here,'../firebase-applet-config.json'))).projectId;
const pair=generateKeyPairSync('rsa',{modulusLength:2048});
const pub=pair.publicKey.export({type:'spki',format:'pem'});
const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
function makeToken(uid,overrides={}) {const now=Math.floor(Date.now()/1000);const payload={aud:project,iss:`https://securetoken.google.com/${project}`,sub:uid,iat:now-2,exp:now+300,auth_time:now-3,email_verified:true,email:uid+'@example.test',firebase:{sign_in_provider:'google.com'},...overrides};const text=enc({alg:'RS256',kid:'fixture'})+'.'+enc(payload);return text+'.'+sign('RSA-SHA256',Buffer.from(text),pair.privateKey).toString('base64url');}
const delay=ms=>new Promise(r=>setTimeout(r,ms));
// The staging host can pause for seconds under I/O pressure. Avoid stale HTTP keep-alive
// sockets in the test client (especially across synchronous fixture generation).
const nativeFetch=globalThis.fetch;
globalThis.fetch=(url,opts={})=>{const headers=new Headers(opts.headers);headers.set('Connection','close');return nativeFetch(url,{...opts,headers});};
test('auth, upload, content validation, persistence, range, ownership and soft-delete',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'classupload-test-')); let child;
 try{
  await fs.mkdir(path.join(root,'server'));await fs.mkdir(path.join(root,'dist'));await fs.writeFile(path.join(root,'dist/index.html'),'<h1>fixture only</h1>');
  await fs.copyFile(path.join(here,'server.mjs'),path.join(root,'server/server.mjs'));await fs.copyFile(path.join(here,'../firebase-applet-config.json'),path.join(root,'firebase-applet-config.json'));
  await fs.writeFile(path.join(root,'mock.mjs'),`const actual=globalThis.fetch; globalThis.fetch=(url,opts)=>String(url).startsWith('https://www.googleapis.com/robot/v1/metadata/x509/')?Promise.resolve(new Response(JSON.stringify({fixture:${JSON.stringify(pub)}}),{headers:{'cache-control':'max-age=300'}})):actual(url,opts);`);
  const listener=net.createServer();await new Promise(r=>listener.listen(0,'127.0.0.1',r));const port=listener.address().port;await new Promise(r=>listener.close(r));const origin=`http://127.0.0.1:${port}/classupload`;
  const start=async()=>{child=spawn(process.execPath,['--import',path.join(root,'mock.mjs'),path.join(root,'server/server.mjs')],{env:{...process.env,PORT:String(port),CLASSUPLOAD_DATA:path.join(root,'data'),CLASSUPLOAD_LECTURER_EMAIL:'lecturer@example.test'},stdio:'inherit'});for(let i=0;i<50;i++){try{if((await fetch(origin+'/health')).ok)return;}catch{}await delay(100);}throw Error('Server did not become healthy');};
  const stop=async()=>{if(child&&child.exitCode===null){const p=new Promise(r=>child.once('exit',r));child.kill();await p;}child=null;};
  await start();
  const owner=makeToken('owner'),other=makeToken('other');const headers=t=>({Authorization:'Bearer '+t});const api=(route,init)=>fetch(origin+'/api'+route,init);
  assert.equal((await api('/uploads')).status,401);
  assert.equal((await api('/uploads',{headers:headers(makeToken('owner',{aud:'wrong'}))})).status,401);
  assert.equal((await api('/uploads',{headers:headers(owner.slice(0,-8)+'AAAAAAAA')})).status,401);
  assert.equal((await api('/uploads',{headers:{...headers(owner),'Sec-Fetch-Site':'cross-site'}})).status,403);
  assert.equal((await fetch(origin+'/student/demo')).status,200);
  const lecturer=makeToken('lecturer');
  const projects=()=>api('/projects').then(r=>r.json());
  const adminProjects=()=>api('/projects?scope=lecturer',{headers:headers(lecturer)}).then(r=>r.json());
  const body={title:'Demo title',description:'Demo description',coverUrl:'/classupload/src/assets/images/project_kinetic_city_1796578120224.jpg'};
  const put=(token,slug,mode,data=body)=>api('/projects/'+slug+'?mode='+mode,{method:'PUT',headers:{...headers(token),'Content-Type':'application/json'},body:JSON.stringify(data)});
  const eventController=new AbortController();
  const events=await api('/project-events',{signal:eventController.signal});assert.equal(events.status,200);
  const reader=events.body.getReader();
  assert.match(Buffer.from((await reader.read()).value).toString(),/data: changed/);
  try{
    assert.deepEqual(await projects(),[]);
    assert.equal((await put(other,'demo','create')).status,403);
    assert.equal((await put(lecturer,'demo','create')).status,200);
    assert.match(Buffer.from((await reader.read()).value).toString(),/data: changed/);
    assert.equal((await projects())[0].title,'Demo title');
    assert.equal((await put(lecturer,'demo','import',{...body,title:'Stale title'})).status,200);
    assert.equal((await projects())[0].title,'Demo title');
    assert.equal((await put(lecturer,'demo','edit',{...body,title:'Edited title'})).status,200);
    assert.equal((await projects())[0].title,'Edited title');
    assert.equal((await api('/projects?scope=lecturer',{headers:headers(other)})).status,403);
  }finally{eventController.abort();await reader.cancel().catch(()=>{});}
  const meta=Buffer.from(JSON.stringify({projectId:'demo',title:'Sample',description:'',fileName:'test.png',uploadId:'test-1'})).toString('base64');
  const upload=(body,type='image/png')=>api('/uploads',{method:'POST',headers:{...headers(owner),'Content-Type':type,'X-Upload-Metadata':meta},body});
  assert.equal((await upload(Buffer.from('fake PNG'))).status,415);
  assert.equal((await upload(Buffer.from('x'),'image/svg+xml')).status,415);
  const png=execFileSync('ffmpeg',['-nostdin','-loglevel','error','-f','lavfi','-i','color=c=blue:s=64x48','-frames:v','1','-threads','1','-c:v','png','-f','image2pipe','pipe:1']);
  const waitPreview=async(predicate)=>{
    for(let i=0;i<150;i++){const p=(await projects())[0];if(p&&predicate(p))return p;await delay(100);}
    throw Error('Expected preview did not become ready');
  };
  assert.equal((await projects())[0].thumbnailUrl,null);
  const result=await upload(png);assert.equal(result.status,201);const item=await result.json();assert.equal(item.uploaderUid,'owner');assert.equal(item.source,'server');
  const imagePreview=await waitPreview(p=>p.thumbnailUrl?.endsWith(item.id));
  const previewResponse=await fetch(origin.replace('/classupload','')+imagePreview.thumbnailUrl);
  assert.equal(previewResponse.status,200);assert.equal(previewResponse.headers.get('content-type'),'image/jpeg');
  assert.deepEqual(Buffer.from(await previewResponse.arrayBuffer()).subarray(0,3),Buffer.from([255,216,255]));
  const videoPath=path.join(root,'fixture.mp4');
  execFileSync('ffmpeg',['-nostdin','-loglevel','error','-f','lavfi','-i','color=c=red:s=96x64:r=5','-t','1','-c:v','mpeg4','-threads','1','-y',videoPath]);
  const videoResult=await upload(await fs.readFile(videoPath),'video/mp4');assert.equal(videoResult.status,201);
  const video=await videoResult.json();
  const videoPreview=await waitPreview(p=>p.thumbnailUrl?.endsWith(video.id));
  assert.equal(videoPreview.thumbnailMediaType,'video');
  assert.equal((await fetch(origin.replace('/classupload','')+videoPreview.thumbnailUrl)).status,200);
  // Verify all originals, numbering for the same student, and format-specific extensions.
  const allReady=await api('/project-archives/demo',{method:'POST',headers:headers(lecturer)});
  assert.equal(allReady.status,200);assert.equal((await allReady.json()).count,2);
  const allZip=await api('/project-archives/demo',{headers:{Cookie:allReady.headers.get('set-cookie').split(';')[0]}});
  assert.equal(allZip.status,200);
  const allBytes=Buffer.from(await allZip.arrayBuffer()),end=allBytes.length-22;
  assert.equal(allBytes.readUInt32LE(end),0x06054b50);assert.equal(allBytes.readUInt16LE(end+10),2);
  let cursor=allBytes.readUInt32LE(end+16);
  const unpacked=new Map();
  for(let i=0;i<2;i++){
    assert.equal(allBytes.readUInt32LE(cursor),0x02014b50);
    const nameLen=allBytes.readUInt16LE(cursor+28),extra=allBytes.readUInt16LE(cursor+30),comment=allBytes.readUInt16LE(cursor+32);
    const name=allBytes.subarray(cursor+46,cursor+46+nameLen).toString('utf8');
    const loc=allBytes.readUInt32LE(cursor+42),size=allBytes.readUInt32LE(cursor+20);
    const data=loc+30+allBytes.readUInt16LE(loc+26)+allBytes.readUInt16LE(loc+28);
    unpacked.set(name,inflateRawSync(allBytes.subarray(data,data+size)));
    cursor+=46+nameLen+extra+comment;
  }
  assert.deepEqual(unpacked.get('Edited title_owner@example.test_01.png'),png);
  assert.deepEqual(unpacked.get('Edited title_owner@example.test_02.mp4'),await fs.readFile(videoPath));
  // Optionally validate against the system's independent ZIP reader.
  if(process.env.CLASSUPLOAD_TEST_UNZIP==='1'){
    const archive=path.join(root,'all.zip');await fs.writeFile(archive,allBytes);
    execFileSync('unzip',['-t',archive]);
  }
  assert.equal((await fetch(origin.replace('/classupload','')+imagePreview.thumbnailUrl)).status,404);
  assert.equal((await api('/uploads/'+video.id,{method:'DELETE',headers:headers(owner)})).status,200);
  await waitPreview(p=>p.thumbnailUrl?.endsWith(item.id));
  const audioPath=path.join(root,'fixture.mp3');
  execFileSync('ffmpeg',['-nostdin','-loglevel','error','-f','lavfi','-i','sine=frequency=440:duration=1','-c:a','libmp3lame','-threads','1','-y',audioPath]);
  const mp3=await fs.readFile(audioPath);
  assert.equal((await upload(Buffer.from('ID3bogus payload'),'audio/mpeg')).status,415);
  assert.equal((await upload(png,'audio/mpeg')).status,415);
  const audioRes=await upload(mp3,'audio/mpeg');assert.equal(audioRes.status,201);
  const audio=await audioRes.json();assert.equal(audio.mediaType,'audio');assert.equal(audio.mimeType,'audio/mpeg');
  const audioPreview=await waitPreview(p=>p.thumbnailUrl?.endsWith(audio.id));assert.equal(audioPreview.thumbnailMediaType,'audio');
  assert.equal((await fetch(origin.replace('/classupload','')+audioPreview.thumbnailUrl)).status,200);
  const audioList=await api('/uploads',{headers:headers(owner)});const audioCookie=audioList.headers.get('set-cookie').split(';')[0];
  const audioRange=await fetch(origin.replace('/classupload','')+audio.mediaUrl,{headers:{Cookie:audioCookie,Range:'bytes=0-31'}});
  assert.equal(audioRange.status,206);assert.equal(audioRange.headers.get('content-type'),'audio/mpeg');assert.deepEqual(Buffer.from(await audioRange.arrayBuffer()),mp3.subarray(0,32));
  const audioReady=await api('/project-archives/demo',{method:'POST',headers:headers(lecturer)});assert.equal(audioReady.status,200);assert.equal((await audioReady.json()).count,2);
  const audioZip=await api('/project-archives/demo',{headers:{Cookie:audioReady.headers.get('set-cookie').split(';')[0]}});
  assert.equal(audioZip.status,200);
  const audioBytes=Buffer.from(await audioZip.arrayBuffer());let pos=audioBytes.readUInt32LE(audioBytes.length-6);let audioFound=false;
  for(let i=0;i<2;i++){const n=audioBytes.readUInt16LE(pos+28),x=audioBytes.readUInt16LE(pos+30),c=audioBytes.readUInt16LE(pos+32);
    const name=audioBytes.subarray(pos+46,pos+46+n).toString('utf8');
    if(name.endsWith('_02.mp3')){const loc=audioBytes.readUInt32LE(pos+42),start=loc+30+audioBytes.readUInt16LE(loc+26)+audioBytes.readUInt16LE(loc+28);assert.deepEqual(inflateRawSync(audioBytes.subarray(start,start+audioBytes.readUInt32LE(pos+20))),mp3);audioFound=true;}
    pos+=46+n+x+c;
  }
  assert.ok(audioFound);
  assert.equal((await api('/uploads/'+audio.id,{method:'DELETE',headers:headers(owner)})).status,200);
  await waitPreview(p=>p.thumbnailUrl?.endsWith(item.id));
  // Build a minimal valid one-page PDF with correct xref offsets; no external fixtures.
  const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R >>','<< /Length 26 >>\nstream\n0 0 1 rg 20 20 100 80 re f\nendstream'];
  let pdfText='%PDF-1.4\n';const offsets=[];
  for(const [i,obj] of objs.entries()){offsets.push(Buffer.byteLength(pdfText));pdfText+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';}
  const xref=Buffer.byteLength(pdfText);pdfText+='xref\n0 5\n0000000000 65535 f \n'+offsets.map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
  const pdf=Buffer.from(pdfText);
  assert.equal((await upload(png,'application/pdf')).status,415);
  assert.equal((await upload(Buffer.from('%PDF-1.4 fake'),'application/pdf')).status,415);
  const pdfMeta=Buffer.from(JSON.stringify({projectId:'demo',title:'Document',description:'',fileName:'lesson.pdf',uploadId:'test-pdf'})).toString('base64');
  const pdfResult=await api('/uploads',{method:'POST',headers:{...headers(owner),'Content-Type':'application/pdf','X-Upload-Metadata':pdfMeta},body:pdf});assert.equal(pdfResult.status,201);
  const doc=await pdfResult.json();assert.equal(doc.mediaType,'pdf');assert.equal(doc.mimeType,'application/pdf');
  const docPreview=await waitPreview(p=>p.thumbnailUrl?.endsWith(doc.id));assert.equal(docPreview.thumbnailMediaType,'pdf');
  const docUrl=origin.replace('/classupload','')+doc.mediaUrl;
  const docList=await api('/uploads',{headers:headers(owner)});const docCookie=docList.headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(docUrl)).status,401);
  assert.equal((await fetch(docUrl+'?preview=1')).status,401);
  const docCover=await fetch(docUrl+'?preview=1',{headers:{Cookie:docCookie}});assert.equal(docCover.status,200);assert.equal(docCover.headers.get('content-type'),'image/jpeg');
  assert.deepEqual(Buffer.from(await docCover.arrayBuffer()).subarray(0,3),Buffer.from([255,216,255]));
  const docRange=await fetch(docUrl,{headers:{Cookie:docCookie,Range:'bytes=0-7'}});assert.equal(docRange.status,206);assert.equal(docRange.headers.get('content-type'),'application/pdf');assert.match(docRange.headers.get('content-disposition'),/^inline/);assert.deepEqual(Buffer.from(await docRange.arrayBuffer()),pdf.subarray(0,8));
  const docDownload=await fetch(docUrl+'?download=1',{headers:{Cookie:docCookie}});assert.equal(docDownload.status,200);assert.match(docDownload.headers.get('content-disposition'),/^attachment.*lesson\.pdf/);assert.deepEqual(Buffer.from(await docDownload.arrayBuffer()),pdf);
  const docReady=await api('/project-archives/demo',{method:'POST',headers:headers(lecturer)});assert.equal(docReady.status,200);assert.equal((await docReady.json()).count,2);
  const docZip=await api('/project-archives/demo',{headers:{Cookie:docReady.headers.get('set-cookie').split(';')[0]}});assert.equal(docZip.status,200);
  const docBytes=Buffer.from(await docZip.arrayBuffer());let docPos=docBytes.readUInt32LE(docBytes.length-6);let docFound=false;
  for(let i=0;i<2;i++){const n=docBytes.readUInt16LE(docPos+28),x=docBytes.readUInt16LE(docPos+30),c=docBytes.readUInt16LE(docPos+32);const name=docBytes.subarray(docPos+46,docPos+46+n).toString('utf8');if(name.endsWith('_02.pdf')){const loc=docBytes.readUInt32LE(docPos+42),start=loc+30+docBytes.readUInt16LE(loc+26)+docBytes.readUInt16LE(loc+28);assert.deepEqual(inflateRawSync(docBytes.subarray(start,start+docBytes.readUInt32LE(docPos+20))),pdf);docFound=true;}docPos+=46+n+x+c;}assert.ok(docFound);
  assert.equal((await api('/uploads/'+doc.id,{method:'DELETE',headers:headers(owner)})).status,200);
  await waitPreview(p=>p.thumbnailUrl?.endsWith(item.id));
  const listing=await api('/uploads',{headers:headers(other)});assert.equal(listing.status,200);assert.equal((await listing.json()).length,1);const c=listing.headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(`http://127.0.0.1:${port}${item.mediaUrl}`)).status,401);
  const range=await fetch(`http://127.0.0.1:${port}${item.mediaUrl}`,{headers:{Cookie:c,Range:'bytes=0-7'}});assert.equal(range.status,206);assert.deepEqual(Buffer.from(await range.arrayBuffer()),png.subarray(0,8));
  assert.equal((await api('/uploads/'+item.id,{method:'DELETE',headers:headers(other)})).status,403);
  const visibility=()=>api('/project-visibility?slug=demo');
  const toggle=(token,hidden)=>api('/project-visibility/demo?hidden='+hidden,{method:'PUT',headers:headers(token)});
  assert.deepEqual(await (await visibility()).json(),{demo:false});
  assert.equal((await toggle(other,true)).status,403);
  assert.equal((await api('/project-visibility/demo?hidden=true',{method:'PUT'})).status,401);
  assert.equal((await toggle(lecturer,true)).status,200);
  assert.deepEqual(await (await visibility()).json(),{demo:true});
  assert.deepEqual(await projects(),[]);assert.equal((await adminProjects())[0].hidden,true);
  const thumbUrl=origin.replace('/classupload','')+imagePreview.thumbnailUrl;
  assert.equal((await fetch(thumbUrl)).status,404);
  assert.equal((await fetch(thumbUrl,{headers:{Cookie:c}})).status,404);
  assert.equal((await (await api('/uploads',{headers:headers(owner)})).json()).length,0);
  assert.equal((await upload(png)).status,404);
  assert.equal((await fetch(`http://127.0.0.1:${port}${item.mediaUrl}`,{headers:{Cookie:c}})).status,404);
  assert.equal((await api('/uploads/'+item.id,{method:'DELETE',headers:headers(owner)})).status,404);
  // Move the hidden submission to another project and back, preserving ID and bytes.
  assert.equal((await put(lecturer,'destination','create',{...body,title:'수업 / Project'})).status,200);
  const move=(token,from,to)=>api('/uploads/'+item.id+'/move',{method:'PUT',headers:{...headers(token),'Content-Type':'application/json'},body:JSON.stringify({from,to})});
  assert.equal((await move(owner,'demo','destination')).status,403);
  assert.equal((await move(lecturer,'demo','missing')).status,404);
  const moved=await move(lecturer,'demo','destination');assert.equal(moved.status,200);
  const movedItem=await moved.json();assert.equal(movedItem.id,item.id);assert.equal(movedItem.projectId,'destination');assert.equal(movedItem.uploaderUid,item.uploaderUid);assert.equal(movedItem.createdAt,item.createdAt);
  assert.equal((await move(lecturer,'demo','destination')).status,409);
  assert.equal((await (await api('/uploads',{headers:headers(owner)})).json())[0].projectId,'destination');
  assert.equal((await fetch(thumbUrl)).status,404);
  const ready=await api('/project-archives/destination',{method:'POST',headers:headers(lecturer)});
  assert.equal(ready.status,200);const readyBody=await ready.json();assert.equal(readyBody.count,1);assert.equal(readyBody.filename,'수업 _ Project.zip');
  assert.equal((await api('/project-archives/destination',{method:'POST',headers:headers(owner)})).status,403);
  assert.equal((await api('/project-archives/destination')).status,401);
  assert.equal((await api('/project-archives/destination',{headers:{Cookie:c}})).status,403);
  const zipCookie=ready.headers.get('set-cookie').split(';')[0];
  const zip=await api('/project-archives/destination',{headers:{Cookie:zipCookie}});
  assert.equal(zip.status,200);assert.match(zip.headers.get('content-disposition'),/filename\*=UTF-8/);
  const bytes=Buffer.from(await zip.arrayBuffer());
  assert.equal(bytes.readUInt32LE(0),0x04034b50);
  const eocd=bytes.length-22;assert.equal(bytes.readUInt32LE(eocd),0x06054b50);assert.equal(bytes.readUInt16LE(eocd+10),1);
  const central=bytes.readUInt32LE(eocd+16);assert.equal(bytes.readUInt32LE(central),0x02014b50);
  const name=bytes.subarray(central+46,central+46+bytes.readUInt16LE(central+28)).toString('utf8');
  assert.equal(name,'수업 _ Project_owner@example.test_01.png');
  const offset=30+bytes.readUInt16LE(26)+bytes.readUInt16LE(28);
  assert.deepEqual(inflateRawSync(bytes.subarray(offset,offset+bytes.readUInt32LE(central+20))),png);
  assert.equal((await move(lecturer,'destination','demo')).status,200);
  assert.equal((await api('/project-archives/destination',{method:'POST',headers:headers(lecturer)})).status,409);
  assert.equal((await api('/projects/destination',{method:'DELETE',headers:headers(lecturer)})).status,200);
  for(let i=0;i<100;i++){const p=(await adminProjects()).find(p=>p.slug==='demo');if(p?.thumbnailUrl)break;await delay(100);}
  const lecturerList=await api('/uploads',{headers:headers(lecturer)});assert.equal((await lecturerList.json()).length,1);
  const lecturerCookie=lecturerList.headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(thumbUrl,{headers:{Cookie:lecturerCookie}})).status,200);
  assert.equal((await fetch(`http://127.0.0.1:${port}${item.mediaUrl}`,{headers:{Cookie:lecturerCookie,Range:'bytes=0-7'}})).status,206);
  await stop();await start();
  assert.deepEqual(await (await visibility()).json(),{demo:true});
  assert.equal((await toggle(lecturer,false)).status,200);
  assert.deepEqual(await (await visibility()).json(),{demo:false});
  assert.equal((await projects())[0].title,'Edited title');
  await waitPreview(p=>p.thumbnailUrl?.endsWith(item.id));
  assert.equal((await (await api('/uploads',{headers:headers(owner)})).json()).length,1);
  assert.equal((await api('/uploads/'+item.id,{method:'DELETE',headers:headers(owner)})).status,200);assert.equal((await (await api('/uploads',{headers:headers(owner)})).json()).length,0);assert.deepEqual(await fs.readFile(path.join(root,'data/trash',item.id,'media')),png);
  assert.equal((await projects())[0].thumbnailUrl,null);
  assert.equal((await fetch(thumbUrl)).status,404);
  assert.equal((await api('/projects/demo',{method:'DELETE',headers:headers(lecturer)})).status,200);
  assert.deepEqual(await projects(),[]);
  assert.equal((await put(lecturer,'demo','import')).status,200);
  assert.deepEqual(await projects(),[]);
  await stop();await start();assert.deepEqual(await projects(),[]);
  await stop();
 }finally{if(child&&child.exitCode===null){const done=new Promise(r=>child.once('exit',r));child.kill();await done;}await fs.rm(root,{recursive:true,force:true});}
});

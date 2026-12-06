// Isolated test: temporary synthetic RSA identity, never production credentials.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {promises as fs} from 'node:fs';
import {spawn} from 'node:child_process';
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
test('auth, upload, content validation, persistence, range, ownership and soft-delete',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'classupload-test-')); let child;
 try{
  await fs.mkdir(path.join(root,'server'));await fs.mkdir(path.join(root,'dist'));await fs.writeFile(path.join(root,'dist/index.html'),'<h1>fixture only</h1>');
  await fs.copyFile(path.join(here,'server.mjs'),path.join(root,'server/server.mjs'));await fs.copyFile(path.join(here,'../firebase-applet-config.json'),path.join(root,'firebase-applet-config.json'));
  await fs.writeFile(path.join(root,'mock.mjs'),`const actual=globalThis.fetch; globalThis.fetch=(url,opts)=>String(url).startsWith('https://www.googleapis.com/robot/v1/metadata/x509/')?Promise.resolve(new Response(JSON.stringify({fixture:${JSON.stringify(pub)}}),{headers:{'cache-control':'max-age=300'}})):actual(url,opts);`);
  const listener=net.createServer();await new Promise(r=>listener.listen(0,'127.0.0.1',r));const port=listener.address().port;await new Promise(r=>listener.close(r));const origin=`http://127.0.0.1:${port}/classupload`;
  const start=async()=>{child=spawn(process.execPath,['--import',path.join(root,'mock.mjs'),path.join(root,'server/server.mjs')],{env:{...process.env,PORT:String(port),CLASSUPLOAD_DATA:path.join(root,'data')},stdio:'inherit'});for(let i=0;i<50;i++){try{if((await fetch(origin+'/health')).ok)return;}catch{}await delay(100);}throw Error('Server did not become healthy');};
  const stop=async()=>{if(child&&child.exitCode===null){const p=new Promise(r=>child.once('exit',r));child.kill();await p;}child=null;};
  await start();
  const owner=makeToken('owner'),other=makeToken('other');const headers=t=>({Authorization:'Bearer '+t});const api=(route,init)=>fetch(origin+'/api'+route,init);
  assert.equal((await api('/uploads')).status,401);
  assert.equal((await api('/uploads',{headers:headers(makeToken('owner',{aud:'wrong'}))})).status,401);
  assert.equal((await api('/uploads',{headers:headers(owner.slice(0,-8)+'AAAAAAAA')})).status,401);
  assert.equal((await api('/uploads',{headers:{...headers(owner),'Sec-Fetch-Site':'cross-site'}})).status,403);
  assert.equal((await fetch(origin+'/student/demo')).status,200);
  const meta=Buffer.from(JSON.stringify({projectId:'demo',title:'Sample',description:'',fileName:'test.png',uploadId:'test-1'})).toString('base64');
  const upload=(body,type='image/png')=>api('/uploads',{method:'POST',headers:{...headers(owner),'Content-Type':type,'X-Upload-Metadata':meta},body});
  assert.equal((await upload(Buffer.from('fake PNG'))).status,415);
  assert.equal((await upload(Buffer.from('x'),'image/svg+xml')).status,415);
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9x0AAAAASUVORK5CYII=','base64');
  const result=await upload(png);assert.equal(result.status,201);const item=await result.json();assert.equal(item.uploaderUid,'owner');assert.equal(item.source,'server');
  const listing=await api('/uploads',{headers:headers(other)});assert.equal(listing.status,200);assert.equal((await listing.json()).length,1);const c=listing.headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(`http://127.0.0.1:${port}${item.mediaUrl}`)).status,401);
  const range=await fetch(`http://127.0.0.1:${port}${item.mediaUrl}`,{headers:{Cookie:c,Range:'bytes=0-7'}});assert.equal(range.status,206);assert.deepEqual(Buffer.from(await range.arrayBuffer()),png.subarray(0,8));
  assert.equal((await api('/uploads/'+item.id,{method:'DELETE',headers:headers(other)})).status,403);
  await stop();await start();assert.equal((await (await api('/uploads',{headers:headers(owner)})).json()).length,1);
  assert.equal((await api('/uploads/'+item.id,{method:'DELETE',headers:headers(owner)})).status,200);assert.equal((await (await api('/uploads',{headers:headers(owner)})).json()).length,0);assert.deepEqual(await fs.readFile(path.join(root,'data/trash',item.id,'media')),png);
  await stop();
 }finally{if(child&&child.exitCode===null){const done=new Promise(r=>child.once('exit',r));child.kill();await done;}await fs.rm(root,{recursive:true,force:true});}
});

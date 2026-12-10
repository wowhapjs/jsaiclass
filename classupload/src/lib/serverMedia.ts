import { auth } from './firebase';
import type { AuthUser, MediaSubmission, MediaType, ProjectItem } from '../types';
const API = '/classupload/api';
async function token() {
  if (!auth.currentUser) throw new Error('Please sign in with Google.');
  return auth.currentUser.getIdToken();
}
async function request(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${await token()}`);
  const result = await fetch(API + path, {...init, headers, credentials: 'same-origin', cache: 'no-store'});
  if (!result.ok) throw new Error((await result.json().catch(() => null))?.error || `Server request failed (${result.status}).`);
  return result;
}
export async function clearMediaSession() {
  try { await fetch(API + '/session', {method: 'DELETE', credentials: 'same-origin'}); } catch { /* sign-out still proceeds */ }
}
export type ServerUploadHandle = {promise: Promise<MediaSubmission>; cancel: () => void};
export function startServerMediaUpload(params: {projectId: string; file: File; mediaType: MediaType; title: string; description: string; user: AuthUser; uploadId: string; onProgress: (progress: {percent: number; bytesTransferred: number; totalBytes: number}) => void}): ServerUploadHandle {
  let xhr: XMLHttpRequest | null = null;
  let canceled = false;
  const promise = new Promise<MediaSubmission>((resolve, reject) => {
    void token().then(t => {
      if (canceled) { reject(new Error('Upload canceled.')); return; }
      const x = xhr = new XMLHttpRequest();
      x.open('POST', API + '/uploads');
      x.timeout = 15 * 60 * 1000;
      x.setRequestHeader('Authorization', `Bearer ${t}`);
      x.setRequestHeader('Content-Type', params.mediaType === 'text' ? 'text/plain' : params.mediaType === 'pdf' ? 'application/pdf' : params.mediaType === 'audio' ? 'audio/mpeg' : params.file.type);
      x.setRequestHeader('X-Upload-Metadata', btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify({projectId: params.projectId, title: params.title, description: params.description, fileName: params.file.name, uploadId: params.uploadId})))));
      x.upload.onprogress = e => params.onProgress({percent: Math.min(99,Math.round(100*e.loaded/params.file.size)),bytesTransferred:e.loaded,totalBytes:params.file.size});
      x.onerror = () => reject(new Error('Upload connection failed.'));
      x.ontimeout = () => reject(new Error('Upload timed out.'));
      x.onabort = () => reject(new Error('Upload canceled.'));
      x.onload = () => {
        try {
          const body = JSON.parse(x.responseText);
          if (x.status !== 201) throw new Error(body.error || `Upload failed (${x.status}).`);
          params.onProgress({percent:100,bytesTransferred:params.file.size,totalBytes:params.file.size});
          resolve(body);
        } catch (error) { reject(error); }
      };
      x.send(params.file);
    }).catch(reject);
  });
  return {promise, cancel: () => {canceled = true; xhr?.abort();}};
}
export function subscribeServerMediaUploads(onData: (items: MediaSubmission[])=>void, onError?: (error: Error)=>void) {
  let active=true,busy=false,pending=false,reported=false;
  const controller=new AbortController();
  async function refresh(){
    if(!active)return;
    if(busy){pending=true;return;}
    busy=true;
    try{
      const data=await (await request('/uploads',{signal:controller.signal})).json();
      if(active)onData(data);reported=false;
    }catch(error){if(active&&!reported){reported=true;onError?.(error instanceof Error?error:new Error('Could not load uploads.'));}}
    finally{busy=false;if(pending&&active){pending=false;void refresh();}}
  }
  const source=new EventSource(API+'/project-events');
  source.onmessage=()=>void refresh();
  source.onopen=()=>void refresh();
  const timer=setInterval(()=>void refresh(),5000);
  const onFocus=()=>void refresh();
  window.addEventListener('focus',onFocus);
  void refresh();
  return()=>{active=false;controller.abort();source.close();clearInterval(timer);window.removeEventListener('focus',onFocus);};
}
export async function deleteServerMediaUpload(item: MediaSubmission) { await request('/uploads/' + encodeURIComponent(item.id), {method:'DELETE'}); }

export async function readProjectVisibility(slugs: string[]): Promise<Record<string, boolean>> {
  const unique = [...new Set(slugs.map(s=>s.toLowerCase()))];
  const results: Record<string, boolean> = Object.create(null);
  for (let i=0;i<unique.length;i+=100) {
    const batch=unique.slice(i,i+100);
    const params=new URLSearchParams(batch.map(s=>['slug',s]));
    const response=await fetch(API+'/project-visibility?'+params,{cache:'no-store',credentials:'same-origin'});
    if (!response.ok) throw new Error('Could not check project visibility.');
    const data=await response.json();
    for(const slug of batch) {
      if(typeof data[slug]!=='boolean') throw new Error('Invalid visibility response.');
      results[slug]=data[slug];
    }
  }
  return results;
}
export async function updateProjectVisibility(slug: string, hidden: boolean) {
  await request('/project-visibility/'+encodeURIComponent(slug)+'?hidden='+hidden,{method:'PUT'});
}

export async function readServerProjects(lecturer: boolean, signal?: AbortSignal): Promise<ProjectItem[]> {
  const response = lecturer
    ? await request('/projects?scope=lecturer',{signal})
    : await fetch(API+'/projects',{cache:'no-store',credentials:'same-origin',signal});
  if(!response.ok) throw new Error('Could not load projects.');
  const data=await response.json();
  if(!Array.isArray(data)) throw new Error('Invalid project list.');
  return data;
}
export async function saveServerProject(project: ProjectItem, mode: 'create'|'edit'|'import') {
  return (await request('/projects/'+encodeURIComponent(project.slug.toLowerCase())+'?mode='+mode,{
    method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(project),
  })).json() as Promise<ProjectItem|null>;
}
export async function deleteServerProject(slug:string) {
  await request('/projects/'+encodeURIComponent(slug),{method:'DELETE'});
}
export function subscribeServerProjects(lecturer:boolean,onData:(projects:ProjectItem[])=>void,onError:()=>void) {
  let active=true,busy=false,pending=false;
  const controller=new AbortController();
  async function refresh(){
    if(!active)return;
    if(busy){pending=true;return;}
    busy=true;
    try{const items=await readServerProjects(lecturer,controller.signal);if(active)onData(items);}
    catch{if(active)onError();}
    finally{busy=false;if(pending&&active){pending=false;void refresh();}}
  }
  const source=new EventSource(API+'/project-events');
  source.onmessage=()=>void refresh();
  source.onopen=()=>void refresh();
  const timer=setInterval(()=>void refresh(),5000);
  const onFocus=()=>void refresh();
  window.addEventListener('focus',onFocus);
  void refresh();
  return()=>{active=false;controller.abort();source.close();clearInterval(timer);window.removeEventListener('focus',onFocus);};
}

export async function moveServerSubmission(item:MediaSubmission,to:string):Promise<MediaSubmission>{
  return (await request('/uploads/'+encodeURIComponent(item.id)+'/move',{
    method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({from:item.projectId,to})
  })).json();
}
export async function downloadProjectArchive(slug:string):Promise<number>{
  const endpoint='/project-archives/'+encodeURIComponent(slug);
  const ready=await (await request(endpoint,{method:'POST'})).json() as {filename:string;count:number};
  // Use the native browser download manager, not a memory-heavy Blob.
  const link=document.createElement('a');
  link.href=API+endpoint;link.download=ready.filename;
  document.body.appendChild(link);link.click();link.remove();
  return ready.count;
}

export async function recommendSubmission(slug:string,submissionId:string|null):Promise<{submissionId:string|null}>{
  return (await request('/recommendations/'+encodeURIComponent(slug),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({submissionId})})).json();
}

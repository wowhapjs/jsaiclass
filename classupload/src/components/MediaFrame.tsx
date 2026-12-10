import { useEffect, useRef, useState } from 'react';
import { Film, Music2, FileText, Copy, Check, Star, ExternalLink, Download, Image as ImageIcon } from 'lucide-react';

interface ResilientImageProps {
  src: string;
  alt: string;
  title?: string;
  className?: string;
  dark?: boolean;
}

export function ResilientImage({
  src,
  alt,
  title,
  className = 'w-full h-full object-cover',
  dark = false,
}: ResilientImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`w-full h-full flex flex-col items-center justify-center gap-2 p-6 text-center ${
          dark
            ? 'bg-gradient-to-br from-[#18181B] via-[#111114] to-[#09090B] text-zinc-400'
            : 'bg-gradient-to-br from-[#EFEFEC] via-[#E4E4E7] to-[#D4D4D8] text-[#52525B]'
        }`}
      >
        <ImageIcon className="w-6 h-6 opacity-60" strokeWidth={1.5} />
        {title && <span className="text-xs font-medium line-clamp-2 max-w-[200px]">{title}</span>}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
      loading="lazy"
    />
  );
}

interface VideoPosterPlaceholderProps {
  title: string;
  dark?: boolean;
}

export function VideoPosterPlaceholder({ title, dark = true }: VideoPosterPlaceholderProps) {
  return (
    <div
      className={`w-full h-full flex flex-col items-center justify-center gap-2 p-6 text-center ${
        dark
          ? 'bg-gradient-to-br from-[#18181B] via-[#0F172A]/50 to-[#09090B] text-zinc-300'
          : 'bg-gradient-to-br from-[#E4E4E7] to-[#D4D4D8] text-[#3F3F46]'
      }`}
    >
      <Film className="w-7 h-7 opacity-70" strokeWidth={1.5} />
      <span className="text-xs font-medium line-clamp-2 max-w-[220px]">{title}</span>
    </div>
  );
}

export function AudioFrame({src,title,autoPlay=false,onDuration}:{src?:string;title:string;autoPlay?:boolean;onDuration?:(seconds:number)=>void}){
  return <div className="w-full h-full min-h-0 flex flex-col justify-center items-center gap-3 bg-gradient-to-br from-[#172554] via-[#111827] to-[#09090B] text-white px-4 py-3 text-center">
    <Music2 className="w-10 h-10 sm:w-12 sm:h-12 text-blue-200" strokeWidth={1.5}/>
    <span className="text-sm font-semibold line-clamp-2 max-w-full break-words">{title}</span><span className="text-[10px] tracking-widest text-blue-200">MP3 AUDIO</span>
    {src&&<audio key={src} src={src} controls autoPlay={autoPlay} preload={onDuration?'metadata':'none'} aria-label={'Play '+title} onLoadedMetadata={e=>onDuration?.(e.currentTarget.duration)} className="w-full max-w-md" />}
  </div>;
}

// Untrusted PDFs are never embedded in the classroom's DOM. The native viewer opens
// in a separate tab; a server-generated first-page JPEG and original download remain available.
export function PdfFrame({src,title}:{src?:string;title:string}){
  const [failed,setFailed]=useState(false);
  const local=src?.startsWith('blob:');
  return <div className="w-full h-full min-h-0 flex flex-col items-center justify-center gap-2 bg-[#18181B] text-white p-3 text-center overflow-hidden">
    {src&&!local&&!failed ? <img key={src} src={src+'?preview=1'} alt={title+' — first page'} onError={()=>setFailed(true)} loading="lazy" className="min-h-0 flex-1 max-w-full object-contain rounded-sm"/> : <div className="flex flex-col items-center justify-center gap-2 min-h-0 flex-1"><FileText className="w-10 h-10 sm:w-12 sm:h-12 text-red-300" strokeWidth={1.5}/><span className="text-xs font-semibold line-clamp-2 break-all">{title}</span><span className="text-[10px] tracking-widest text-red-300">PDF DOCUMENT</span></div>}
    {src&&<div className="flex flex-wrap justify-center gap-2 shrink-0"><a href={src} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-md bg-white text-zinc-900 px-3 py-2 text-xs font-semibold"><ExternalLink className="w-3.5 h-3.5"/> Open PDF</a>{!local&&<a href={src+'?download=1'} className="inline-flex items-center gap-1.5 rounded-md border border-white/25 px-3 py-2 text-xs font-medium"><Download className="w-3.5 h-3.5"/> Save PDF</a>}</div>}
  </div>;
}

/** Render untrusted prompts as plain text, never HTML. Preserve original whitespace when copying. */
export function TextFrame({src,title}:{src:string;title:string}){
  const [value,setValue]=useState<string|null>(null);
  const [error,setError]=useState('');
  const [copied,setCopied]=useState(false);
  const bodyRef=useRef<HTMLPreElement>(null);
  useEffect(()=>{
    const controller=new AbortController();setValue(null);setError('');setCopied(false);
    fetch(src,{credentials:'same-origin',cache:'no-store',signal:controller.signal})
      .then(r=>{if(!r.ok)throw Error('Could not load prompt. Refresh to retry.');return r.arrayBuffer();})
      .then(t=>{if(!controller.signal.aborted)setValue(new TextDecoder('utf-8',{ignoreBOM:true}).decode(t));})
      .catch(e=>{if(!controller.signal.aborted)setError(e.message||'Could not load prompt.');});
    return ()=>controller.abort();
  },[src]);
  async function copy(){
    if(value===null)return;
    try{
      if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(value);
      else throw Error('Clipboard unavailable');
      setCopied(true);
    }catch{
      const node=bodyRef.current;
      if(node){const selection=window.getSelection();const range=document.createRange();range.selectNodeContents(node);selection?.removeAllRanges();selection?.addRange(range);}
      setError('Select and copy the highlighted text.');
    }
  }
  return <div className="w-full h-full min-h-0 min-w-0 flex flex-col gap-2 bg-[#F7F7F5] text-[#111113] p-3 sm:p-4">
    <div className="flex items-center gap-2 pr-12 min-w-0 shrink-0"><FileText className="w-4 h-4 shrink-0 text-[#1D4ED8]"/><span className="text-xs font-semibold truncate">{title}</span><span className="text-[10px] text-[#71717A] shrink-0">TEXT</span></div>
    <pre ref={bodyRef} tabIndex={0} aria-label="Prompt text" className="flex-1 min-h-0 overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere] select-text rounded-lg bg-white border border-[#E4E4E7] p-3 text-sm leading-relaxed">{value??(error||'Loading prompt…')}</pre>
    <div className="flex items-center justify-between gap-2 shrink-0"><button type="button" disabled={value===null} onClick={()=>void copy()} className="inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-lg bg-[#1D4ED8] text-white text-sm font-semibold disabled:opacity-50">{copied?<Check className="w-4 h-4"/>:<Copy className="w-4 h-4"/>}{copied?'Copied!':'Copy prompt'}</button><span className="text-[11px] text-[#52525B]" aria-live="polite">{error||(copied?'Copied to clipboard':'')}</span></div>
  </div>;
}
export function RecommendationStar({selected,busy=false,onClick}:{selected:boolean;busy?:boolean;onClick:()=>void}){
  return <button type="button" aria-pressed={selected} aria-label={selected?'Remove my recommendation':'Recommend this work'} title={selected?'Remove recommendation':'Recommend this work (one per project)'} disabled={busy} onClick={e=>{e.stopPropagation();onClick();}} className="absolute top-2 right-2 z-20 w-11 h-11 rounded-full bg-black/80 border border-white/60 text-white shadow-md inline-flex items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300 disabled:opacity-60"><Star className={selected?'w-6 h-6 fill-yellow-400 text-yellow-400':'w-6 h-6 text-white'} strokeWidth={1.8}/></button>;
}

import { useState } from 'react';
import { Film, Music2, FileText, ExternalLink, Download, Image as ImageIcon } from 'lucide-react';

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

import { useState } from 'react';
import { Film, Music2, Image as ImageIcon } from 'lucide-react';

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

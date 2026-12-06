import { Eye, EyeOff } from 'lucide-react';

export function ProjectVisibilityToggle({hidden,disabled,onToggle,compact=false}: {hidden:boolean;disabled:boolean;onToggle:()=>void;compact?:boolean}) {
  return (
    <button type="button" role="switch" aria-checked={hidden}
      aria-label="Hide project from students" disabled={disabled}
      title={disabled ? 'Sign in as lecturer and check connection to change visibility' : hidden ? 'Show project to students' : 'Hide project from students'}
      onClick={onToggle}
      className={`inline-flex items-center gap-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed ${compact?'p-1.5':'px-2.5 py-1.5'} ${hidden?'border-[#FCD34D] bg-[#FEF3C7] text-[#92400E]':'border-[#E4E4E7] bg-white text-[#52525B] hover:bg-[#F4F4F5]'}`}>
      {hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
      {!compact && <span>{hidden ? 'Hidden from students' : 'Hide from students'}</span>}
      <span aria-hidden="true" className={`relative inline-flex w-7 h-4 rounded-full items-center p-0.5 ${hidden?'bg-[#B45309]':'bg-[#A1A1AA]'}`}>
        <span className={`w-3 h-3 rounded-full bg-white transition-transform ${hidden?'translate-x-3':'translate-x-0'}`} />
      </span>
    </button>
  );
}

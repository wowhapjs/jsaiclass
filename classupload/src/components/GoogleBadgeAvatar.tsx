import { useState } from 'react';

export function GoogleLogoSvg({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.56-5.17 3.56-8.65z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.88-3c-1.07.72-2.45 1.15-4.05 1.15-3.12 0-5.76-2.11-6.7-4.94H1.3v3.09A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.3 14.3a7.21 7.21 0 0 1 0-4.6V6.61H1.3a12 12 0 0 0 0 10.78l4-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.3 6.61l4 3.09C6.24 6.86 8.88 4.75 12 4.75z"
      />
    </svg>
  );
}

interface GoogleBadgeAvatarProps {
  name: string;
  photoUrl?: string;
  size?: 'xs' | 'sm' | 'md';
  showGoogleMark?: boolean;
  darkSurface?: boolean;
}

const AVATAR_TONES = [
  'bg-[#1E3A8A] text-white',
  'bg-[#18181B] text-white',
  'bg-[#0F766E] text-white',
  'bg-[#3F3F46] text-white',
  'bg-[#3730A3] text-white',
];

function getInitial(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'G';
  return trimmed.slice(0, 1).toUpperCase();
}

function getToneClass(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) % AVATAR_TONES.length;
  }
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

export function GoogleBadgeAvatar({
  name,
  photoUrl,
  size = 'sm',
  showGoogleMark = true,
  darkSurface = false,
}: GoogleBadgeAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const dims =
    size === 'xs'
      ? 'w-6 h-6 text-[11px]'
      : size === 'md'
        ? 'w-9 h-9 text-sm'
        : 'w-7 h-7 text-xs';

  const markDims =
    size === 'xs'
      ? 'w-3 h-3 p-[1.5px] -bottom-0.5 -right-0.5'
      : size === 'md'
        ? 'w-4 h-4 p-[2px] -bottom-0.5 -right-0.5'
        : 'w-3.5 h-3.5 p-[1.5px] -bottom-0.5 -right-0.5';

  const ringClass = darkSurface ? 'ring-[#111114]' : 'ring-white';
  const hasPhoto = Boolean(photoUrl && photoUrl.trim().length > 0 && !imgFailed);

  return (
    <span className="relative inline-flex shrink-0 select-none" title={`${name} (Google)`}>
      {hasPhoto ? (
        <img
          src={photoUrl}
          alt={`${name} Google profile`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`${dims} rounded-full object-cover border ${
            darkSurface ? 'border-white/15' : 'border-black/10'
          }`}
        />
      ) : (
        <span
          className={`${dims} ${getToneClass(name)} rounded-full inline-flex items-center justify-center font-medium`}
          aria-hidden="true"
        >
          {getInitial(name)}
        </span>
      )}

      {showGoogleMark && (
        <span
          className={`absolute ${markDims} rounded-full bg-white ring-1 ${ringClass} inline-flex items-center justify-center shadow-xs`}
          aria-label="Google account"
        >
          <GoogleLogoSvg className="w-full h-full" />
        </span>
      )}
    </span>
  );
}

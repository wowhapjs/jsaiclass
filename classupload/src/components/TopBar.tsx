import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LogOut } from 'lucide-react';
import type { AuthUser, SiteSection } from '../types';
import { GoogleBadgeAvatar, GoogleLogoSvg } from './GoogleBadgeAvatar';

interface TopBarProps {
  section: SiteSection;
  currentPath: string;
  user: AuthUser | null;
  authReady: boolean;
  authLoading: boolean;
  onNavigate: (path: string) => void;
  onOpenNewProject?: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function TopBar({
  section,
  currentPath,
  user,
  authReady,
  authLoading,
  onNavigate,
  onOpenNewProject,
  onSignIn,
  onSignOut,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenuOpen(false);
    }
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen]);

  const brandTarget =
    section === 'student' ? '/student' : section === 'lecturer' ? '/lecturer' : '/';

  return (
    <header className="sticky top-0 z-30 bg-[#F7F7F5]/92 backdrop-blur-md border-b border-[#E4E4E7]">
      <div className="max-w-[1280px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <a
          href={'/classupload' + brandTarget}
          onClick={(e) => {
            e.preventDefault();
            onNavigate(brandTarget);
          }}
          className="font-display text-[17px] font-semibold tracking-tight text-[#111113] hover:text-[#1D4ED8] transition-colors whitespace-nowrap shrink-0"
        >
          ICC Media Class
        </a>

        {/* Zone 2: Clean single-line navigation scoped strictly to the current site */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#52525B]"
        >
          {section === 'portal' && (
            <>
              <a
                href="/classupload/lecturer"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/lecturer');
                }}
                className="py-1 border-b border-transparent hover:text-[#111113] hover:border-[#A1A1AA] transition-colors whitespace-nowrap shrink-0"
              >
                Lecturer
              </a>
              <a
                href="/classupload/student"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/student');
                }}
                className="py-1 border-b border-transparent hover:text-[#111113] hover:border-[#A1A1AA] transition-colors whitespace-nowrap shrink-0"
              >
                Student
              </a>
            </>
          )}

          {section === 'lecturer' && (
            <>
              <a
                href="/classupload/lecturer"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/lecturer');
                }}
                className={`py-1 border-b transition-colors whitespace-nowrap shrink-0 ${
                  currentPath === '/lecturer'
                    ? 'text-[#111113] border-[#111113]'
                    : 'border-transparent hover:text-[#111113] hover:border-[#A1A1AA]'
                }`}
              >
                Projects
              </a>
              {onOpenNewProject && (
                <button
                  type="button"
                  onClick={onOpenNewProject}
                  className="py-1 border-b border-transparent hover:text-[#111113] hover:border-[#A1A1AA] transition-colors whitespace-nowrap shrink-0"
                >
                  New Project
                </button>
              )}
              <a
                href="/classupload/student"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/student');
                }}
                className="py-1 border-b border-transparent hover:text-[#111113] hover:border-[#A1A1AA] transition-colors whitespace-nowrap shrink-0"
              >
                Student Site
              </a>
            </>
          )}

          {section === 'student' && (
            <a
              href="/classupload/student"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/student');
              }}
              className={`py-1 border-b transition-colors whitespace-nowrap shrink-0 ${
                currentPath === '/student'
                  ? 'text-[#111113] border-[#111113]'
                  : 'border-transparent hover:text-[#111113] hover:border-[#A1A1AA]'
              }`}
            >
              Projects
            </a>
          )}
        </nav>

        {/* Zone 3: Single primary action (Google Sign-In via Firebase) */}
        <div className="shrink-0 relative" ref={menuRef}>
          {!authReady ? (
            <div className="h-9 w-28 rounded-lg bg-[#E4E4E7]/70 animate-pulse" aria-hidden="true" />
          ) : user ? (
            <>
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className="flex items-center gap-2.5 pl-1.5 pr-3 py-1.5 rounded-lg bg-white border border-[#E4E4E7] hover:border-[#A1A1AA] transition-colors whitespace-nowrap shrink-0"
              >
                <GoogleBadgeAvatar name={user.displayName} photoUrl={user.photoURL} size="xs" />
                <span className="text-sm font-medium text-[#111113] max-w-[110px] sm:max-w-[140px] truncate">
                  {user.displayName}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-[#71717A]" />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-64 bg-white border border-[#E4E4E7] rounded-xl shadow-lg p-3 z-40"
                >
                  <div className="flex items-center gap-3 px-2 py-2 border-b border-[#E4E4E7]">
                    <GoogleBadgeAvatar name={user.displayName} photoUrl={user.photoURL} size="md" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#111113] truncate">
                        {user.displayName}
                      </p>
                      <p className="text-xs text-[#71717A] truncate">{user.email}</p>
                    </div>
                  </div>
                  <p className="px-2 pt-2.5 pb-1.5 text-[11px] text-[#71717A] leading-relaxed">
                    Your Google photo and name are shown on uploads and comments.
                  </p>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onSignOut();
                    }}
                    className="mt-1 w-full flex items-center gap-2 px-2.5 py-2 text-sm text-[#111113] hover:bg-[#F4F4F5] rounded-lg transition-colors whitespace-nowrap"
                  >
                    <LogOut className="w-4 h-4 text-[#52525B]" />
                    Sign Out
                  </button>
                </div>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              disabled={authLoading}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#111113] text-white rounded-lg hover:bg-[#27272A] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <span className="w-4 h-4 rounded-full bg-white p-[2px] inline-flex items-center justify-center shrink-0">
                <GoogleLogoSvg className="w-full h-full" />
              </span>
              {authLoading ? 'Signing in...' : 'Sign in with Google'}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

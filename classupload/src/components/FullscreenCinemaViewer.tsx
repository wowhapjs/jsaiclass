import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Film,
  Music2,
  FileText,
  Star,
  Maximize2,
  MessageSquare,
  Minimize2,
  Pause,
  Play,
  X,
} from 'lucide-react';
import type { AuthUser, CommentItem, MediaSubmission } from '../types';
import { formatFileSize, formatRelativeTime } from '../lib/classroomStore';
import { GoogleBadgeAvatar } from './GoogleBadgeAvatar';
import { CommentThread } from './CommentThread';
import { AudioFrame, PdfFrame, ResilientImage, TextFrame, RecommendationStar } from './MediaFrame';

type VendorFullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
  mozRequestFullScreen?: () => Promise<void> | void;
  msRequestFullscreen?: () => Promise<void> | void;
};

type VendorDocument = Document & {
  webkitFullscreenElement?: Element | null;
  mozFullScreenElement?: Element | null;
  msFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  mozCancelFullScreen?: () => Promise<void> | void;
  msExitFullscreen?: () => Promise<void> | void;
};

type VendorVideoElement = HTMLVideoElement & {
  webkitEnterFullscreen?: () => void;
};

function getNativeFullscreenElement(): Element | null {
  const doc = document as VendorDocument;
  return (
    doc.fullscreenElement ||
    doc.webkitFullscreenElement ||
    doc.mozFullScreenElement ||
    doc.msFullscreenElement ||
    null
  );
}

interface FullscreenCinemaViewerProps {
  submissions: MediaSubmission[];
  initialIndex: number;
  autoRequestFullscreen?: boolean;
  projectTitle: string;
  allComments: CommentItem[];
  user: AuthUser | null;
  canModerate?: boolean;
  onAddComment: (
    submissionId: string,
    text: string,
    parentId: string | null,
    replyToName?: string,
  ) => void;
  onDeleteComment: (commentId: string) => void;
  onRequestSignIn: () => void;
  onRecommend:(submission:MediaSubmission)=>void;
  recommendationBusy:boolean;
  showRecommendationCounts?:boolean;
  onClose: () => void;
}

export function FullscreenCinemaViewer({
  submissions,
  initialIndex,
  autoRequestFullscreen = false,
  projectTitle,
  allComments,
  user,
  canModerate = true,
  onAddComment,
  onDeleteComment,
  onRequestSignIn,
  onRecommend,recommendationBusy,showRecommendationCounts=false,
  onClose,
}: FullscreenCinemaViewerProps) {
  const [index, setIndex] = useState(
    Math.max(0, Math.min(initialIndex, Math.max(0, submissions.length - 1))),
  );
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [fullscreenNote, setFullscreenNote] = useState<string>('');
  const [showComments, setShowComments] = useState(false);
  const [slideshowOn, setSlideshowOn] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const current = submissions[index] || null;
  const currentComments = current
    ? allComments.filter((c) => c.submissionId === current.id)
    : [];

  const goPrev = useCallback(() => {
    setIndex((prev) => (prev - 1 + submissions.length) % submissions.length);
  }, [submissions.length]);

  const goNext = useCallback(() => {
    setIndex((prev) => (prev + 1) % submissions.length);
  }, [submissions.length]);

  const enterNativeFullscreen = useCallback(async () => {
    const el = containerRef.current as VendorFullscreenElement | null;
    if (!el) return;
    setFullscreenNote('');
    try {
      if (typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen();
        return;
      }
      if (typeof el.webkitRequestFullscreen === 'function') {
        await el.webkitRequestFullscreen();
        return;
      }
      if (typeof el.mozRequestFullScreen === 'function') {
        await el.mozRequestFullScreen();
        return;
      }
      if (typeof el.msRequestFullscreen === 'function') {
        await el.msRequestFullscreen();
        return;
      }
      const vid = videoRef.current as VendorVideoElement | null;
      if (vid && typeof vid.webkitEnterFullscreen === 'function') {
        vid.webkitEnterFullscreen();
        return;
      }
      setFullscreenNote('Showing in window fullscreen mode for this browser.');
    } catch {
      setFullscreenNote('Native fullscreen was blocked by the browser or frame. Showing in window fullscreen mode.');
    }
  }, []);

  const exitNativeFullscreen = useCallback(async () => {
    const doc = document as VendorDocument;
    try {
      if (getNativeFullscreenElement()) {
        if (typeof doc.exitFullscreen === 'function') {
          await doc.exitFullscreen();
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          await doc.webkitExitFullscreen();
        } else if (typeof doc.mozCancelFullScreen === 'function') {
          await doc.mozCancelFullScreen();
        } else if (typeof doc.msExitFullscreen === 'function') {
          await doc.msExitFullscreen();
        }
      }
    } catch {
      // Ignore exit errors
    }
  }, []);

  const toggleNativeFullscreen = useCallback(() => {
    if (getNativeFullscreenElement()) {
      void exitNativeFullscreen();
    } else {
      void enterNativeFullscreen();
    }
  }, [enterNativeFullscreen, exitNativeFullscreen]);

  const handleClose = useCallback(() => {
    void exitNativeFullscreen();
    onClose();
  }, [exitNativeFullscreen, onClose]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function handleFsChange() {
      setIsNativeFullscreen(Boolean(getNativeFullscreenElement()));
    }

    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    document.addEventListener('mozfullscreenchange', handleFsChange);
    document.addEventListener('MSFullscreenChange', handleFsChange);

    if (autoRequestFullscreen) {
      void enterNativeFullscreen();
    }

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
      document.removeEventListener('mozfullscreenchange', handleFsChange);
      document.removeEventListener('MSFullscreenChange', handleFsChange);
    };
  }, [autoRequestFullscreen, enterNativeFullscreen]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (isTyping) return;

      if (e.key === 'Escape') {
        if (getNativeFullscreenElement()) {
          void exitNativeFullscreen();
        } else {
          handleClose();
        }
      } else if (e.key === 'ArrowLeft' && submissions.length > 1) {
        goPrev();
      } else if (e.key === 'ArrowRight' && submissions.length > 1) {
        goNext();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleNativeFullscreen();
      } else if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        setShowComments((prev) => !prev);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exitNativeFullscreen, goNext, goPrev, handleClose, submissions.length, toggleNativeFullscreen]);

  useEffect(() => {
    if (!slideshowOn || !current || current.mediaType !== 'image' || submissions.length <= 1) {
      return;
    }
    const timer = setInterval(() => {
      setIndex((prev) => (prev + 1) % submissions.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [slideshowOn, current, submissions.length]);

  if (!current) return null;

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${current.title} fullscreen viewer`}
      className="cinema-fullscreen fixed inset-0 z-50 bg-[#050505] text-zinc-100 flex flex-col select-none"
    >
      {/* Top Cinema Control Bar */}
      <div className="flex items-center justify-between gap-4 px-4 sm:px-6 h-14 border-b border-white/10 bg-[#050505]/90 backdrop-blur-md shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-mono text-xs tabular-nums text-zinc-400 shrink-0">
            {String(index + 1).padStart(2, '0')} / {String(submissions.length).padStart(2, '0')}
          </span>
          <span className="text-zinc-700" aria-hidden="true">
            ·
          </span>
          <span className="text-xs sm:text-sm font-medium text-zinc-200 truncate">
            {projectTitle}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {submissions.length > 1 && (
            <button
              type="button"
              onClick={() => setSlideshowOn((prev) => !prev)}
              className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                slideshowOn
                  ? 'bg-white text-[#050505] border-white'
                  : 'border-white/15 text-zinc-200 hover:bg-white/10'
              }`}
              title="Auto-advance images every 5s"
            >
              {slideshowOn ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {slideshowOn ? 'Playing' : 'Slideshow'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowComments((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap tabular-nums ${
              showComments
                ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                : 'border-white/15 text-zinc-200 hover:bg-white/10'
            }`}
            title="Toggle comments (C)"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Comments</span> {currentComments.length}
          </button>

          <button
            type="button"
            onClick={toggleNativeFullscreen}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/15 text-zinc-100 hover:bg-white/10 transition-colors whitespace-nowrap"
            title="Toggle browser fullscreen (F)"
          >
            {isNativeFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Exit Fullscreen</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Fullscreen</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close viewer"
            className="w-9 h-9 rounded-lg inline-flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
            title="Close (ESC)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {fullscreenNote && (
        <div className="px-6 py-1.5 text-center text-[11px] text-zinc-300 bg-white/[0.06] border-b border-white/10">
          {fullscreenNote}
        </div>
      )}

      {/* Main Screening Stage + Optional Comment Drawer */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div className="flex-1 min-w-0 relative flex flex-col">
          <div className="flex-1 min-h-0 relative flex items-center justify-center p-4 sm:p-8">
            {submissions.length > 1 && (
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous submission"
                className="absolute left-3 sm:left-5 z-10 w-11 h-11 rounded-full bg-black/65 border border-white/15 text-white hover:bg-black hover:border-white/40 inline-flex items-center justify-center transition-colors"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            <div className="w-full h-full flex items-center justify-center max-w-[1600px]">
              {user&&user.uid!==current.uploaderUid&&<RecommendationStar selected={!!current.recommendedByMe} busy={recommendationBusy} onClick={()=>onRecommend(current)}/>}
              {current.mediaType === 'text' ? <TextFrame key={current.id} src={current.mediaUrl} title={current.title}/> : current.mediaType === 'pdf' ? <PdfFrame key={current.id} src={current.mediaUrl} title={current.title} /> : current.mediaType === 'audio' ? <AudioFrame key={current.id} src={current.mediaUrl} title={current.title} autoPlay /> : current.mediaType === 'video' ? (
                <video
                  key={current.id}
                  ref={videoRef}
                  src={current.mediaUrl}
                  controls
                  autoPlay
                  playsInline
                  className="max-w-full max-h-full rounded-lg bg-black shadow-2xl"
                />
              ) : (
                <ResilientImage
                  key={current.id}
                  src={current.mediaUrl}
                  alt={current.title}
                  title={current.title}
                  dark
                  className="max-w-full max-h-full object-contain rounded-lg shadow-2xl"
                />
              )}
            </div>

            {submissions.length > 1 && (
              <button
                type="button"
                onClick={goNext}
                aria-label="Next submission"
                className="absolute right-3 sm:right-5 z-10 w-11 h-11 rounded-full bg-black/65 border border-white/15 text-white hover:bg-black hover:border-white/40 inline-flex items-center justify-center transition-colors"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>

          <div className="px-5 sm:px-8 py-3.5 border-t border-white/10 bg-[#0A0A0C] flex flex-col md:flex-row md:items-center justify-between gap-3 shrink-0 select-text">
            <div className="flex items-start gap-3 min-w-0">
              <GoogleBadgeAvatar
                name={current.uploaderName}
                photoUrl={current.uploaderPhotoUrl}
                size="md"
                darkSurface
              />
              <div className="min-w-0">
                <h3 className="font-display text-base sm:text-lg font-semibold text-white truncate tracking-wide">
                  {current.title}
                </h3>
                <div className="flex items-center gap-2 text-xs text-zinc-400 flex-wrap mt-0.5">
                  <span className="text-zinc-200 font-medium">{current.uploaderName}</span>
                  <span aria-hidden="true">·</span>
                  <span>{current.mediaType === 'text' ? 'Text' : current.mediaType === 'pdf' ? 'PDF' : current.mediaType === 'audio' ? 'MP3' : current.mediaType === 'video' ? 'Video' : 'Image'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{formatFileSize(current.fileSize)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{formatRelativeTime(current.createdAt)}</span>
                  <span>· Class server</span>
                  {showRecommendationCounts&&<span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 px-2.5 py-1 text-amber-200 font-semibold tabular-nums"><Star className="w-4 h-4 fill-amber-400 text-amber-400"/>{typeof current.recommendationCount==='number'?current.recommendationCount.toLocaleString()+' stars':'—'}</span>}
                </div>
                {current.description && (
                  <p className="text-xs text-zinc-400 mt-1.5 line-clamp-2 max-w-3xl leading-relaxed">
                    {current.description}
                  </p>
                )}
              </div>
            </div>

            <div className="hidden lg:flex items-center gap-3 text-[11px] font-mono text-zinc-500 shrink-0">
              <span>← → Navigate</span>
              <span>·</span>
              <span>F Fullscreen</span>
              <span>·</span>
              <span>C Comments</span>
              <span>·</span>
              <span>ESC Close</span>
            </div>
          </div>

          {submissions.length > 1 && (
            <div className="px-5 sm:px-8 py-2.5 bg-[#050505] border-t border-white/8 overflow-x-auto shrink-0">
              <div className="flex items-center gap-2">
                {submissions.map((item, idx) => {
                  const active = idx === index;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setIndex(idx)}
                      className={`relative w-16 h-10 sm:w-20 sm:h-12 rounded-md overflow-hidden shrink-0 border-2 transition-all ${
                        active
                          ? 'border-white opacity-100 scale-[1.03]'
                          : 'border-transparent opacity-45 hover:opacity-80'
                      }`}
                      title={`${item.title} — ${item.uploaderName}`}
                    >
                      {item.mediaType === 'text' ? <div className="w-full h-full bg-zinc-900 flex items-center justify-center text-blue-200"><FileText className="w-4 h-4"/></div> : item.mediaType === 'pdf' ? <div className="w-full h-full bg-zinc-900 flex items-center justify-center text-red-300"><FileText className="w-4 h-4" /></div> : item.mediaType === 'audio' ? <div className="w-full h-full bg-blue-950 flex items-center justify-center text-blue-200"><Music2 className="w-4 h-4" /></div> : item.mediaType === 'video' ? (
                        <div className="w-full h-full bg-zinc-900 flex items-center justify-center text-zinc-300">
                          <Film className="w-4 h-4" />
                        </div>
                      ) : (
                        <ResilientImage
                          src={item.mediaUrl}
                          alt={item.title}
                          dark
                          className="w-full h-full object-cover"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {showComments && (
          <aside className="w-full sm:w-[360px] lg:w-[400px] bg-[#111114] border-l border-white/10 p-5 overflow-y-auto shrink-0 select-text absolute inset-y-14 right-0 sm:static z-20">
            <CommentThread
              comments={currentComments}
              user={user}
              canModerate={canModerate}
              darkSurface
              onAddComment={(text, parentId, replyToName) =>
                onAddComment(current.id, text, parentId, replyToName)
              }
              onDeleteComment={onDeleteComment}
              onRequestSignIn={onRequestSignIn}
            />
          </aside>
        )}
      </div>
    </div>
  );
}

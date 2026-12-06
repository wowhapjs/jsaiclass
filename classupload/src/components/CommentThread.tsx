import { useMemo, useState, type FormEvent } from 'react';
import { CornerDownRight, Send, Trash2 } from 'lucide-react';
import type { AuthUser, CommentItem } from '../types';
import { formatRelativeTime } from '../lib/classroomStore';
import { GoogleBadgeAvatar, GoogleLogoSvg } from './GoogleBadgeAvatar';

interface CommentThreadProps {
  comments: CommentItem[];
  user: AuthUser | null;
  canModerate?: boolean;
  darkSurface?: boolean;
  onAddComment: (text: string, parentId: string | null, replyToName?: string) => void;
  onDeleteComment: (commentId: string) => void;
  onRequestSignIn: () => void;
}

export function CommentThread({
  comments,
  user,
  canModerate = false,
  darkSurface = false,
  onAddComment,
  onDeleteComment,
  onRequestSignIn,
}: CommentThreadProps) {
  const [draft, setDraft] = useState('');
  const [replyTarget, setReplyTarget] = useState<{
    parentId: string;
    replyToName: string;
  } | null>(null);
  const [replyDraft, setReplyDraft] = useState('');

  const { topLevel, repliesByParent } = useMemo(() => {
    const sorted = [...comments].sort((a, b) => a.createdAt - b.createdAt);
    const roots: CommentItem[] = [];
    const map = new Map<string, CommentItem[]>();
    for (const item of sorted) {
      if (!item.parentId) {
        roots.push(item);
      } else {
        const list = map.get(item.parentId) || [];
        list.push(item);
        map.set(item.parentId, list);
      }
    }
    return { topLevel: roots, repliesByParent: map };
  }, [comments]);

  function handleRootSubmit(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      onRequestSignIn();
      return;
    }
    const clean = draft.trim();
    if (!clean) return;
    onAddComment(clean.slice(0, 600), null);
    setDraft('');
  }

  function handleReplySubmit(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      onRequestSignIn();
      return;
    }
    if (!replyTarget) return;
    const clean = replyDraft.trim();
    if (!clean) return;
    onAddComment(clean.slice(0, 600), replyTarget.parentId, replyTarget.replyToName);
    setReplyDraft('');
    setReplyTarget(null);
  }

  const textPrimary = darkSurface ? 'text-zinc-100' : 'text-[#111113]';
  const textBody = darkSurface ? 'text-zinc-300' : 'text-[#27272A]';
  const textMuted = darkSurface ? 'text-zinc-400' : 'text-[#71717A]';
  const borderLine = darkSurface ? 'border-white/10' : 'border-[#E4E4E7]';
  const inputBg = darkSurface
    ? 'bg-white/6 border-white/12 text-zinc-100 placeholder:text-zinc-500 focus:border-[#3B82F6] focus:bg-white/10'
    : 'bg-[#F7F7F5] border-[#E4E4E7] text-[#111113] placeholder:text-[#71717A] focus:border-[#1D4ED8] focus:bg-white';
  const replySurface = darkSurface ? 'bg-white/[0.04]' : 'bg-[#F7F7F5]';

  return (
    <div className="space-y-5">
      <div className={`flex items-center justify-between pb-3 border-b ${borderLine}`}>
        <h4 className={`text-sm font-semibold ${textPrimary} tabular-nums`}>
          Comments ({comments.length})
        </h4>
        <span className={`text-xs ${textMuted}`}>Google profile displayed</span>
      </div>

      {/* Root comment composer */}
      {user ? (
        <form onSubmit={handleRootSubmit} className="space-y-2.5">
          <div className="flex items-start gap-2.5">
            <div className="pt-1">
              <GoogleBadgeAvatar
                name={user.displayName}
                photoUrl={user.photoURL}
                size="sm"
                darkSurface={darkSurface}
              />
            </div>
            <div className="flex-1 min-w-0">
              <p className={`text-xs font-medium mb-1.5 ${textPrimary}`}>
                {user.displayName}
                <span className={`font-normal ml-1.5 ${textMuted}`}>Google</span>
              </p>
              <textarea
                rows={2}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                maxLength={600}
                placeholder="Write feedback on pacing, lighting, or prompt ideas..."
                className={`w-full px-3.5 py-2.5 text-sm border rounded-xl focus:outline-none transition-colors resize-none leading-relaxed ${inputBg}`}
              />
              <div className="flex items-center justify-between mt-2">
                <span className={`text-[11px] tabular-nums ${textMuted}`}>
                  {draft.length} / 600
                </span>
                <button
                  type="submit"
                  disabled={!draft.trim()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-[#1D4ED8] text-white rounded-lg hover:bg-[#1E40AF] disabled:opacity-40 transition-colors whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  Post Comment
                </button>
              </div>
            </div>
          </div>
        </form>
      ) : (
        <div
          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border ${borderLine} ${
            darkSurface ? 'bg-white/[0.03]' : 'bg-[#F7F7F5]'
          }`}
        >
          <p className={`text-xs leading-relaxed ${textMuted}`}>
            Sign in with Google to post comments and replies under your Google icon and name.
          </p>
          <button
            type="button"
            onClick={onRequestSignIn}
            className={`inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              darkSurface
                ? 'bg-white text-[#111113] hover:bg-zinc-200'
                : 'bg-[#111113] text-white hover:bg-[#27272A]'
            }`}
          >
            <span className="w-3.5 h-3.5 rounded-full bg-white p-[1px] inline-flex items-center justify-center">
              <GoogleLogoSvg className="w-full h-full" />
            </span>
            Sign in with Google
          </button>
        </div>
      )}

      {/* Comments list */}
      {topLevel.length === 0 ? (
        <p className={`py-6 text-center text-sm ${textMuted}`}>
          No comments yet. Be the first to share feedback.
        </p>
      ) : (
        <ul className={`divide-y ${darkSurface ? 'divide-white/8' : 'divide-[#E4E4E7]'}`}>
          {topLevel.map((comment) => {
            const replies = repliesByParent.get(comment.id) || [];
            const canDeleteRoot =
              canModerate || (user !== null && user.uid === comment.authorUid);
            const isReplyingHere = replyTarget?.parentId === comment.id;

            return (
              <li key={comment.id} className="py-4 first:pt-2 last:pb-0">
                <div className="flex items-start gap-3">
                  <GoogleBadgeAvatar
                    name={comment.authorName}
                    photoUrl={comment.authorPhotoUrl}
                    size="sm"
                    darkSurface={darkSurface}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        <span className={`text-[13px] font-semibold truncate ${textPrimary}`}>
                          {comment.authorName}
                        </span>
                        <span className={`text-[11px] ${textMuted}`} aria-hidden="true">
                          ·
                        </span>
                        <span className={`text-[11px] tabular-nums ${textMuted}`}>
                          {formatRelativeTime(comment.createdAt)}
                        </span>
                      </div>

                      {canDeleteRoot && (
                        <button
                          type="button"
                          onClick={() => onDeleteComment(comment.id)}
                          aria-label="Delete comment"
                          className={`p-1 rounded-md transition-colors ${
                            darkSurface
                              ? 'text-zinc-500 hover:text-red-400 hover:bg-white/5'
                              : 'text-[#A1A1AA] hover:text-[#DC2626] hover:bg-[#FEE2E2]/40'
                          }`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <p
                      className={`mt-1.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${textBody}`}
                    >
                      {comment.text}
                    </p>

                    <div className="mt-2 flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() => {
                          if (!user) {
                            onRequestSignIn();
                            return;
                          }
                          setReplyTarget({
                            parentId: comment.id,
                            replyToName: comment.authorName,
                          });
                          setReplyDraft('');
                        }}
                        className={`inline-flex items-center gap-1 text-xs font-medium transition-colors whitespace-nowrap ${
                          darkSurface
                            ? 'text-zinc-400 hover:text-white'
                            : 'text-[#52525B] hover:text-[#1D4ED8]'
                        }`}
                      >
                        <CornerDownRight className="w-3.5 h-3.5" />
                        Reply
                        {replies.length > 0 && (
                          <span className="tabular-nums opacity-80">({replies.length})</span>
                        )}
                      </button>
                    </div>

                    {/* Nested replies */}
                    {replies.length > 0 && (
                      <ul className="mt-3 space-y-2.5 pl-1 sm:pl-2">
                        {replies.map((reply) => {
                          const canDeleteReply =
                            canModerate || (user !== null && user.uid === reply.authorUid);

                          return (
                            <li
                              key={reply.id}
                              className={`flex items-start gap-2.5 p-3 rounded-xl ${replySurface}`}
                            >
                              <CornerDownRight
                                className={`w-3.5 h-3.5 mt-1.5 shrink-0 ${textMuted}`}
                                aria-hidden="true"
                              />
                              <GoogleBadgeAvatar
                                name={reply.authorName}
                                photoUrl={reply.authorPhotoUrl}
                                size="xs"
                                darkSurface={darkSurface}
                              />
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                    <span
                                      className={`text-xs font-semibold truncate ${textPrimary}`}
                                    >
                                      {reply.authorName}
                                    </span>
                                    <span className={`text-[11px] ${textMuted}`} aria-hidden="true">
                                      ·
                                    </span>
                                    <span className={`text-[11px] tabular-nums ${textMuted}`}>
                                      {formatRelativeTime(reply.createdAt)}
                                    </span>
                                  </div>
                                  {canDeleteReply && (
                                    <button
                                      type="button"
                                      onClick={() => onDeleteComment(reply.id)}
                                      aria-label="Delete reply"
                                      className={`p-1 rounded-md transition-colors ${
                                        darkSurface
                                          ? 'text-zinc-500 hover:text-red-400 hover:bg-white/5'
                                          : 'text-[#A1A1AA] hover:text-[#DC2626] hover:bg-[#FEE2E2]/40'
                                      }`}
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>

                                <p
                                  className={`mt-1 text-[13px] leading-relaxed whitespace-pre-wrap break-words ${textBody}`}
                                >
                                  {reply.replyToName && (
                                    <span
                                      className={`font-medium mr-1.5 ${
                                        darkSurface ? 'text-[#60A5FA]' : 'text-[#1D4ED8]'
                                      }`}
                                    >
                                      @{reply.replyToName}
                                    </span>
                                  )}
                                  {reply.text}
                                </p>

                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!user) {
                                      onRequestSignIn();
                                      return;
                                    }
                                    setReplyTarget({
                                      parentId: comment.id,
                                      replyToName: reply.authorName,
                                    });
                                    setReplyDraft('');
                                  }}
                                  className={`mt-1.5 text-[11px] font-medium transition-colors ${
                                    darkSurface
                                      ? 'text-zinc-400 hover:text-white'
                                      : 'text-[#52525B] hover:text-[#1D4ED8]'
                                  }`}
                                >
                                  Reply
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {/* Inline reply composer */}
                    {isReplyingHere && user && (
                      <form
                        onSubmit={handleReplySubmit}
                        className={`mt-3 p-3 rounded-xl border ${borderLine} ${replySurface} space-y-2`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className={textMuted}>
                            Replying to <strong className={textPrimary}>@{replyTarget.replyToName}</strong> as{' '}
                            {user.displayName}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setReplyTarget(null);
                              setReplyDraft('');
                            }}
                            className={`text-[11px] hover:underline ${textMuted}`}
                          >
                            Cancel
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          value={replyDraft}
                          onChange={(e) => setReplyDraft(e.target.value)}
                          maxLength={600}
                          autoFocus
                          placeholder="Write a reply..."
                          className={`w-full px-3 py-2 text-[13px] border rounded-lg focus:outline-none transition-colors resize-none leading-relaxed ${inputBg}`}
                        />
                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={!replyDraft.trim()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1D4ED8] text-white rounded-lg hover:bg-[#1E40AF] disabled:opacity-40 transition-colors whitespace-nowrap"
                          >
                            <Send className="w-3 h-3" />
                            Post Reply
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FolderInput,
  Search,
  Star,
  Film,
  Music2,
  Maximize2,
  MessageSquare,
  Pencil,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import type { AuthUser, CommentItem, MediaSubmission, ProjectItem } from '../types';
import { formatFileSize, formatRelativeTime } from '../lib/classroomStore';
import { GoogleBadgeAvatar, GoogleLogoSvg } from './GoogleBadgeAvatar';
import { AudioFrame, PdfFrame, ResilientImage, TextFrame, RecommendationStar } from './MediaFrame';
import { UploadPanel } from './UploadPanel';
import { CommentThread } from './CommentThread';
import { ProjectVisibilityToggle } from './ProjectVisibilityToggle';

type MediaFilter = 'all' | 'video' | 'image' | 'audio' | 'pdf' | 'text';
type SortKey = 'newest' | 'oldest' | 'comments' | 'author' | 'stars';

interface ProjectDetailPageProps {
  mode: 'lecturer' | 'student';
  project: ProjectItem;
  isVirtualProject?: boolean;
  submissions: MediaSubmission[];
  comments: CommentItem[];
  user: AuthUser | null;
  serverLoading: boolean;
  onBack: () => void;
  onEditProject?: () => void;
  hiddenFromStudents?: boolean;
  visibilityDisabled?: boolean;
  onToggleVisibility?: () => void;
  onCopyStudentLink?: () => void;
  moveTargets?: ProjectItem[];
  onMoveSubmission?: (submission:MediaSubmission,to:string)=>Promise<void>;
  onDownloadAll?: ()=>Promise<void>;
  onRequestSignIn: () => void;
  onUploaded: (submission: MediaSubmission) => void;
  onRecommend:(submission:MediaSubmission)=>void;
  recommendationBusy:boolean;
  showRecommendationCounts?:boolean;
  onDeleteSubmission: (submission: MediaSubmission) => void;
  onOpenCinema: (index: number, autoFullscreen: boolean) => void;
  onAddComment: (
    submissionId: string,
    text: string,
    parentId: string | null,
    replyToName?: string,
  ) => void;
  onDeleteComment: (commentId: string) => void;
}

export function ProjectDetailPage({
  mode,
  project,
  isVirtualProject = false,
  submissions,
  comments,
  user,
  serverLoading,
  onBack,
  onEditProject,
  hiddenFromStudents = false,
  visibilityDisabled = true,
  onToggleVisibility,
  onCopyStudentLink,
  moveTargets,
  onMoveSubmission,
  onDownloadAll,
  onRequestSignIn,
  onUploaded,
  onRecommend,recommendationBusy,showRecommendationCounts=false,
  onDeleteSubmission,
  onOpenCinema,
  onAddComment,
  onDeleteComment,
}: ProjectDetailPageProps) {
  const [filter, setFilter] = useState<MediaFilter>('all');
  const [sortBy, setSortBy] = useState<SortKey>(showRecommendationCounts?'stars':'newest');
  const [expandedCommentId, setExpandedCommentId] = useState<string | null>(null);
  const [detailSubmissionId, setDetailSubmissionId] = useState<string | null>(null);
  const [confirmDeleteSubId, setConfirmDeleteSubId] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [moving,setMoving]=useState<MediaSubmission|null>(null);
  const [savingAll,setSavingAll]=useState(false);
  const [archiveError,setArchiveError]=useState('');
  const downloadLock=useRef(false);

  const isLecturer = mode === 'lecturer';
  useEffect(()=>{setSortBy(showRecommendationCounts?'stars':'newest');},[showRecommendationCounts,project.slug]);
  const topStars=showRecommendationCounts?submissions.reduce((max,item)=>Math.max(max,item.recommendationCount??0),0):0;

  const commentCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of comments) {
      map.set(c.submissionId, (map.get(c.submissionId) || 0) + 1);
    }
    return map;
  }, [comments]);

  const filteredSubmissions = useMemo(() => {
    const base =
      filter === 'all' ? submissions : submissions.filter((s) => s.mediaType === filter);
    const list = [...base];
    if (sortBy === 'stars' && showRecommendationCounts) {
      list.sort((a,b)=>(b.recommendationCount??-1)-(a.recommendationCount??-1)||b.createdAt-a.createdAt||a.id.localeCompare(b.id));
    } else if (sortBy === 'newest') {
      list.sort((a, b) => b.createdAt - a.createdAt);
    } else if (sortBy === 'oldest') {
      list.sort((a, b) => a.createdAt - b.createdAt);
    } else if (sortBy === 'comments') {
      list.sort(
        (a, b) => (commentCountMap.get(b.id) || 0) - (commentCountMap.get(a.id) || 0),
      );
    } else if (sortBy === 'author') {
      list.sort((a, b) => a.uploaderName.localeCompare(b.uploaderName, 'en'));
    }
    return list;
  }, [submissions, filter, sortBy, commentCountMap, showRecommendationCounts]);

  const videoCount = submissions.filter((s) => s.mediaType === 'video').length;
  const imageCount = submissions.filter((s) => s.mediaType === 'image').length;
  const audioCount = submissions.filter((s) => s.mediaType === 'audio').length;
  const pdfCount = submissions.filter((s) => s.mediaType === 'pdf').length;
  const textCount=submissions.filter(s=>s.mediaType==='text').length;
  const star=(item:MediaSubmission)=>user&&user.uid!==item.uploaderUid?<RecommendationStar selected={!!item.recommendedByMe} busy={recommendationBusy} onClick={()=>onRecommend(item)}/>:null;

  const activeDetailSubmission = useMemo(
    () => submissions.find((s) => s.id === detailSubmissionId) || null,
    [submissions, detailSubmissionId],
  );

  function openCinemaForSubmission(submissionId: string, autoFullscreen: boolean) {
    const idx = submissions.findIndex((s) => s.id === submissionId);
    onOpenCinema(idx >= 0 ? idx : 0, autoFullscreen);
  }

  async function handleDownload(){
    if(!onDownloadAll||downloadLock.current)return;
    downloadLock.current=true;setSavingAll(true);setArchiveError('');
    try{await onDownloadAll();}catch(error){setArchiveError(error instanceof Error?error.message:'Could not start ZIP download.');}
    finally{downloadLock.current=false;setSavingAll(false);}
  }

  function handleCopy() {
    if (!onCopyStudentLink) return;
    onCopyStudentLink();
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  }

  return (
    <main className="max-w-[1280px] mx-auto px-5 sm:px-8 pt-8 pb-24 space-y-8">
      {/* Back Breadcrumb */}
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#52525B] hover:text-[#111113] transition-colors whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          All Projects
        </button>

        {isLecturer && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {onEditProject && !isVirtualProject && (
              <button type="button" onClick={onEditProject}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#52525B] hover:text-[#111113] px-3 py-1.5 rounded-lg hover:bg-[#EFEFEC] transition-colors whitespace-nowrap">
                <Pencil className="w-3.5 h-3.5" /> Edit Project
              </button>
            )}
            {onToggleVisibility && <ProjectVisibilityToggle hidden={hiddenFromStudents} disabled={visibilityDisabled} onToggle={onToggleVisibility} />}
          </div>
        )}
      </div>

      {/* Project Header (no week or due date) */}
      <section className="pb-7 border-b border-[#E4E4E7]">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2.5 max-w-3xl">
            <div className="flex items-center gap-2 text-xs text-[#71717A] flex-wrap tabular-nums">
              <span className="font-mono text-[#111113]">/classupload/student/{project.slug}</span>
              <span aria-hidden="true">·</span>
              <span>{submissions.length} works</span>
              <span aria-hidden="true">·</span>
              <span>{comments.length} comments</span>
            </div>

            <h1 className="font-display text-2xl sm:text-4xl font-semibold tracking-tight text-[#111113] leading-[1.16]">
              {project.title}
            </h1>

            {project.description && (
              <p className="text-sm sm:text-[15px] text-[#52525B] leading-relaxed">
                {project.description}
              </p>
            )}
          </div>

          {isLecturer && (
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {onCopyStudentLink && (
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium bg-white border border-[#D4D4D8] text-[#111113] rounded-lg hover:bg-[#EFEFEC] transition-colors whitespace-nowrap shrink-0"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-4 h-4 text-[#15803D]" />
                      Copied Student URL
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-[#52525B]" />
                      Copy Student URL
                    </>
                  )}
                </button>
              )}

              {onDownloadAll && (
                <button type="button" onClick={()=>void handleDownload()} disabled={savingAll||serverLoading||!submissions.length} title="Save every original image, video, MP3 and PDF in this project as a ZIP"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium bg-white border border-[#D4D4D8] text-[#111113] rounded-lg hover:bg-[#EFEFEC] transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed">
                  <Download className="w-4 h-4 text-[#52525B]" />{savingAll?'Preparing…':'Save All As'}
                </button>
              )}
              {submissions.length > 0 && (
                <button
                  type="button"
                  onClick={() => onOpenCinema(0, true)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium bg-[#111113] text-white rounded-lg hover:bg-[#27272A] transition-colors whitespace-nowrap shrink-0"
                >
                  <Maximize2 className="w-4 h-4" />
                  Fullscreen Viewer
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {archiveError && <p role="alert" className="text-sm text-[#991B1B]">{archiveError}</p>}

      {/* Sign-in reminder for lecturer viewing cloud submissions */}
      {isLecturer && !user && (
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-xl bg-white border border-[#E4E4E7]">
          <p className="text-xs sm:text-sm text-[#52525B]">
            Sign in with Google to sync all student images, videos, MP3, PDF and text files uploaded to the class server.
          </p>
          <button
            type="button"
            onClick={onRequestSignIn}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium bg-[#111113] text-white rounded-lg hover:bg-[#27272A] transition-colors whitespace-nowrap shrink-0"
          >
            <span className="w-3.5 h-3.5 rounded-full bg-white p-[1px] inline-flex items-center justify-center">
              <GoogleLogoSvg className="w-full h-full" />
            </span>
            Sign in with Google
          </button>
        </section>
      )}

      {/* STUDENT ONLY: Upload Studio */}
      {!isLecturer && (
        <UploadPanel
          projectId={project.slug}
          user={user}
          onRequestSignIn={onRequestSignIn}
          onUploaded={onUploaded}
        />
      )}

      {/* Media Filter & Sort Toolbar */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 flex-wrap">
            <h2 className="font-display text-lg sm:text-xl font-semibold text-[#111113]">
              {isLecturer ? 'Submitted Works' : 'Class Gallery & Feedback'}
            </h2>

            <div
              className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#EFEFEC] rounded-lg max-w-full"
              role="group"
              aria-label="Filter submissions"
            >
              {(
                [
                  { id: 'all', label: `All ${submissions.length}` },
                  { id: 'video', label: `Videos ${videoCount}` },
                  { id: 'image', label: `Images ${imageCount}` },
                  { id: 'audio', label: `MP3 ${audioCount}` },
                  { id: 'pdf', label: `PDF ${pdfCount}` },
                  { id: 'text', label: `Text ${textCount}` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 min-h-11 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap tabular-nums ${
                    filter === tab.id
                      ? 'bg-white text-[#111113] shadow-xs'
                      : 'text-[#52525B] hover:text-[#111113]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3">
            {serverLoading && (
              <span className="text-xs text-[#71717A]">Syncing class server...</span>
            )}
            <label htmlFor="sort-submissions" className="sr-only">
              Sort by
            </label>
            <select
              id="sort-submissions"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="px-3 min-h-11 py-1.5 text-sm font-medium bg-white border border-[#E4E4E7] rounded-lg text-[#111113] focus:border-[#1D4ED8] focus:outline-none"
            >
              {showRecommendationCounts&&<option value="stars">Most Stars (★)</option>}
              <option value="newest">Newest</option>
              <option value="oldest">Oldest</option>
              <option value="comments">Most Commented</option>
              <option value="author">Author Name</option>
            </select>
          </div>
        </div>

        {user&&<p className="text-xs text-[#52525B]">Recommend one other person's work per project. Tap the star to choose, change or remove your recommendation.</p>}
        {showRecommendationCounts&&<div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#52525B]" aria-live="polite">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#111113]"><Star className="w-4 h-4 fill-amber-400 text-amber-500"/> Student recommendations</span>
          <span>{submissions.every(s=>typeof s.recommendationCount==='number')?submissions.reduce((sum,s)=>sum+(s.recommendationCount??0),0).toLocaleString()+' total stars':'Syncing star totals…'}</span>
          {topStars>0&&<span>Top work: {topStars.toLocaleString()} {topStars===1?'star':'stars'}</span>}
        </div>}
        {/* Empty state */}
        {filteredSubmissions.length === 0 ? (
          <div className="bg-white border border-[#E4E4E7] rounded-2xl p-12 text-center space-y-3">
            <p className="font-display text-lg font-semibold text-[#111113]">
              {submissions.length === 0
                ? 'No submissions yet'
                : 'No works match the selected filter'}
            </p>
            <p className="text-sm text-[#52525B] max-w-md mx-auto leading-relaxed">
              {isLecturer
                ? `Share /classupload/student/${project.slug} with your students so they can upload images, videos, MP3, PDF and text files.`
                : 'Select an image, video, MP3, PDF or text above to upload the first submission for this project.'}
            </p>
          </div>
        ) : isLecturer ? (
          /* ===================== LECTURER SCREENING GRID ===================== */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredSubmissions.map((item) => {
              const count = commentCountMap.get(item.id) || 0;
              const confirmingDelete = confirmDeleteSubId === item.id;
              const canDelete =
                (user !== null &&
                  (user.uid === item.uploaderUid || user.email === 'wowhapjs4@gmail.com'));

              return (
                <article
                  key={item.id}
                  className="group bg-white border border-[#E4E4E7] rounded-2xl overflow-hidden flex flex-col hover:border-[#A1A1AA] transition-colors"
                >
                  <div className={`relative bg-[#050505] overflow-hidden ${item.mediaType==='text'?'h-[340px]':'aspect-[16/10]'}`}>
                    {item.mediaType === 'text' ? <TextFrame key={item.id} src={item.mediaUrl} title={item.title}/> : item.mediaType === 'pdf' ? <PdfFrame key={item.id} src={item.mediaUrl} title={item.title} /> : item.mediaType === 'audio' ? <AudioFrame src={item.mediaUrl} title={item.title} /> : item.mediaType === 'video' ? (
                      <video
                        src={item.mediaUrl}
                        muted
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ResilientImage
                        src={item.mediaUrl}
                        alt={item.title}
                        title={item.title}
                        dark
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                    )}

                    {item.mediaType !== 'audio' && item.mediaType !== 'pdf' && item.mediaType !== 'text' && <button
                      type="button"
                      onClick={() => openCinemaForSubmission(item.id, false)}
                      aria-label={`View ${item.title}`}
                      className="absolute inset-0 bg-black/0 group-hover:bg-black/35 transition-colors flex items-center justify-center"
                    >
                      <span className="opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-black/80 text-white text-xs font-medium border border-white/20">
                        {item.mediaType === 'video' ? (
                          <>
                            <Play className="w-3.5 h-3.5 fill-current" />
                            Play Video
                          </>
                        ) : (
                          <>
                            <Maximize2 className="w-3.5 h-3.5" />
                            Inspect
                          </>
                        )}
                      </span>
                    </button>}

                    {star(item)}
                    {showRecommendationCounts&&(item.mediaType==='image'||item.mediaType==='video')&&<div className="pointer-events-none absolute bottom-2 right-2 z-10 flex items-center gap-1.5 rounded-full bg-black/85 border border-white/40 text-white px-3 min-h-9 text-sm font-semibold shadow-md tabular-nums" aria-label={typeof item.recommendationCount==='number'?item.recommendationCount+' recommendations':'Recommendation count loading'}>
                      <Star className="w-4 h-4 fill-amber-400 text-amber-400 shrink-0"/>
                      {typeof item.recommendationCount==='number'?item.recommendationCount.toLocaleString():'—'}
                      {topStars>0&&item.recommendationCount===topStars&&<span className="text-xs text-amber-200 border-l border-white/30 pl-1.5">Top</span>}
                    </div>}
                    {item.mediaType === 'audio' && <span className="pointer-events-none absolute top-3 left-3 w-7 h-7 rounded-full bg-black/70 text-white inline-flex items-center justify-center"><Music2 className="w-3.5 h-3.5" /></span>}
                    {item.mediaType === 'video' && (
                      <span className="pointer-events-none absolute top-3 left-3 w-7 h-7 rounded-full bg-black/70 text-white inline-flex items-center justify-center">
                        <Film className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs text-[#71717A]">
                        <span className="tabular-nums">
                          {item.mediaType === 'text' ? 'Text' : item.mediaType === 'pdf' ? 'PDF' : item.mediaType === 'audio' ? 'MP3' : item.mediaType === 'video' ? 'Video' : 'Image'}
                          {' · '}
                          {formatFileSize(item.fileSize)}
                          {' · '}
                          {formatRelativeTime(item.createdAt)}
                        </span>

                        <div className="flex items-center gap-1 shrink-0">
                          {onMoveSubmission && <button type="button" title="Move to another project" aria-label={'Move '+item.title+' to another project'}
                            onClick={()=>{setConfirmDeleteSubId(null);setMoving(item);}}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[#52525B] hover:bg-[#EFF6FF] hover:text-[#1D4ED8] text-xs font-medium">
                            <FolderInput className="w-3.5 h-3.5" /> Move
                          </button>}
                          {canDelete && (
                            <button type="button" onClick={()=>setConfirmDeleteSubId(confirmingDelete?null:item.id)}
                              aria-label="Delete submission" title="Delete submission"
                              className="p-1 rounded-md text-[#A1A1AA] hover:text-[#DC2626] hover:bg-[#FEE2E2]/50 transition-colors">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <h3 className="font-display text-base font-semibold text-[#111113] line-clamp-1">
                        {item.title}
                      </h3>
                      {showRecommendationCounts&&<p className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#854D0E]"><Star className="w-4 h-4 fill-amber-400 text-amber-500"/>{typeof item.recommendationCount==='number'?item.recommendationCount.toLocaleString()+' '+(item.recommendationCount===1?'recommendation':'recommendations'):'Star count loading…'}{topStars>0&&item.recommendationCount===topStars&&<span className="ml-1 rounded-md bg-amber-100 text-amber-900 px-2 py-0.5 text-xs">Top</span>}</p>}

                      {item.description && (
                        <p className="text-xs text-[#52525B] line-clamp-2 leading-relaxed">
                          {item.description}
                        </p>
                      )}
                    </div>

                    {confirmingDelete ? (
                      <div className="pt-3 border-t border-[#E4E4E7] flex items-center justify-between gap-2 text-xs">
                        <span className="text-[#991B1B] font-medium">Delete submission?</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSubId(null)}
                            className="px-2.5 py-1 rounded border border-[#E4E4E7] text-[#52525B]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteSubId(null);
                              onDeleteSubmission(item);
                            }}
                            className="px-2.5 py-1 rounded bg-[#DC2626] text-white"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="pt-3.5 border-t border-[#E4E4E7] flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <GoogleBadgeAvatar
                            name={item.uploaderName}
                            photoUrl={item.uploaderPhotoUrl}
                            size="xs"
                          />
                          <span className="text-xs font-medium text-[#111113] truncate">
                            {item.uploaderName}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setDetailSubmissionId(item.id)}
                            className="inline-flex items-center gap-1 text-xs text-[#52525B] hover:text-[#111113] tabular-nums px-2 py-1 rounded-md hover:bg-[#F4F4F5] transition-colors whitespace-nowrap"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            {count}
                          </button>
                          <button
                            type="button"
                            onClick={() => openCinemaForSubmission(item.id, true)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#111113] text-white rounded-md hover:bg-[#27272A] transition-colors whitespace-nowrap"
                          >
                            <Maximize2 className="w-3 h-3" />
                            Fullscreen
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          /* ===================== STUDENT GALLERY + COMMENTS/REPLIES ===================== */
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            {filteredSubmissions.map((item) => {
              const itemComments = comments.filter((c) => c.submissionId === item.id);
              const isExpanded = expandedCommentId === item.id;
              const isOwner = user !== null && user.uid === item.uploaderUid;
              const confirmingDelete = confirmDeleteSubId === item.id;

              return (
                <article
                  key={item.id}
                  className="bg-white border border-[#E4E4E7] rounded-2xl overflow-hidden flex flex-col"
                >
                  <div className={`relative bg-[#050505] overflow-hidden ${item.mediaType==='text'?'h-[340px]':'aspect-[16/10]'}`}>
                    {item.mediaType === 'text' ? <TextFrame key={item.id} src={item.mediaUrl} title={item.title}/> : item.mediaType === 'pdf' ? <PdfFrame key={item.id} src={item.mediaUrl} title={item.title} /> : item.mediaType === 'audio' ? <AudioFrame src={item.mediaUrl} title={item.title} /> : item.mediaType === 'video' ? (
                      <video
                        src={item.mediaUrl}
                        controls
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-contain bg-black"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setDetailSubmissionId(item.id)}
                        className="w-full h-full block text-left"
                        aria-label={`Open ${item.title}`}
                      >
                        <ResilientImage
                          src={item.mediaUrl}
                          alt={item.title}
                          title={item.title}
                          dark
                          className="w-full h-full object-cover hover:scale-[1.01] transition-transform duration-300"
                        />
                      </button>
                    )}
                    {star(item)}
                  </div>

                  <div className="p-5 sm:p-6 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <GoogleBadgeAvatar
                          name={item.uploaderName}
                          photoUrl={item.uploaderPhotoUrl}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#111113] truncate">
                            {item.uploaderName}
                          </p>
                          <p className="text-[11px] text-[#71717A] tabular-nums">
                            {item.mediaType === 'text' ? 'Text' : item.mediaType === 'pdf' ? 'PDF' : item.mediaType === 'audio' ? 'MP3' : item.mediaType === 'video' ? 'Video' : 'Image'}
                            {' · '}
                            {formatFileSize(item.fileSize)}
                            {' · '}
                            {formatRelativeTime(item.createdAt)}
                             · Class server
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openCinemaForSubmission(item.id, false)}
                          aria-label="Open larger view"
                          className="p-1.5 rounded-md text-[#71717A] hover:text-[#111113] hover:bg-[#F4F4F5] transition-colors"
                          title="Larger view"
                        >
                          <Maximize2 className="w-4 h-4" />
                        </button>
                        {isOwner && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteSubId(confirmingDelete ? null : item.id)
                            }
                            aria-label="Delete my submission"
                            className="p-1.5 rounded-md text-[#A1A1AA] hover:text-[#DC2626] hover:bg-[#FEE2E2]/50 transition-colors"
                            title="Delete"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <h3 className="font-display text-lg font-semibold text-[#111113]">
                        {item.title}
                      </h3>
                      {item.description && (
                        <p className="text-sm text-[#52525B] leading-relaxed whitespace-pre-wrap">
                          {item.description}
                        </p>
                      )}
                    </div>

                    {confirmingDelete && (
                      <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex items-center justify-between gap-2 text-xs">
                        <span className="text-[#991B1B] font-medium">
                          Delete your submission?
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSubId(null)}
                            className="px-2.5 py-1 rounded bg-white border border-[#E4E4E7] text-[#52525B]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteSubId(null);
                              onDeleteSubmission(item);
                            }}
                            className="px-2.5 py-1 rounded bg-[#DC2626] text-white"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="pt-3.5 border-t border-[#E4E4E7] flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedCommentId(isExpanded ? null : item.id)
                        }
                        aria-expanded={isExpanded}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#111113] hover:text-[#1D4ED8] transition-colors whitespace-nowrap tabular-nums"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        Comments ({itemComments.length})
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5 text-[#71717A]" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-[#71717A]" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setDetailSubmissionId(item.id)}
                        className="text-xs font-medium text-[#52525B] hover:text-[#111113] hover:underline whitespace-nowrap"
                      >
                        Open Details
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="pt-3">
                        <CommentThread
                          comments={itemComments}
                          user={user}
                          canModerate={false}
                          onAddComment={(text, parentId, replyToName) =>
                            onAddComment(item.id, text, parentId, replyToName)
                          }
                          onDeleteComment={onDeleteComment}
                          onRequestSignIn={onRequestSignIn}
                        />
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {moving && onMoveSubmission && <MoveSubmissionDialog key={moving.id} item={moving} current={project} targets={moveTargets??[]}
        onClose={()=>setMoving(null)}
        onMove={async(to)=>{await onMoveSubmission(moving,to);setMoving(null);setDetailSubmissionId(null);}} />}

      {/* Split Submission Detail + Comments Modal */}
      {activeDetailSubmission && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={activeDetailSubmission.title}
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetailSubmissionId(null);
          }}
        >
          <div className="w-full max-w-6xl max-h-[92vh] bg-white rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 shadow-2xl border border-[#E4E4E7]">
            <div className="lg:col-span-7 bg-[#050505] flex flex-col justify-between min-h-[260px] lg:min-h-[560px]">
              <div className="relative flex-1 flex items-center justify-center p-4 sm:p-6 overflow-hidden min-h-0">
                {star(activeDetailSubmission)}
                {activeDetailSubmission.mediaType === 'text' ? <TextFrame key={activeDetailSubmission.id} src={activeDetailSubmission.mediaUrl} title={activeDetailSubmission.title}/> : activeDetailSubmission.mediaType === 'pdf' ? <PdfFrame key={activeDetailSubmission.id} src={activeDetailSubmission.mediaUrl} title={activeDetailSubmission.title} /> : activeDetailSubmission.mediaType === 'audio' ? <AudioFrame src={activeDetailSubmission.mediaUrl} title={activeDetailSubmission.title} /> : activeDetailSubmission.mediaType === 'video' ? (
                  <video
                    src={activeDetailSubmission.mediaUrl}
                    controls
                    playsInline
                    className="max-w-full max-h-[68vh] rounded-lg bg-black"
                  />
                ) : (
                  <ResilientImage
                    src={activeDetailSubmission.mediaUrl}
                    alt={activeDetailSubmission.title}
                    title={activeDetailSubmission.title}
                    dark
                    className="max-w-full max-h-[68vh] object-contain rounded-lg"
                  />
                )}
              </div>
              <div className="px-5 py-3 border-t border-white/10 flex items-center justify-between gap-3 text-xs text-zinc-400">
                <span className="truncate">{activeDetailSubmission.fileName}</span>
                <button
                  type="button"
                  onClick={() => {
                    const id = activeDetailSubmission.id;
                    setDetailSubmissionId(null);
                    openCinemaForSubmission(id, true);
                  }}
                  className="inline-flex items-center gap-1.5 text-zinc-200 hover:text-white whitespace-nowrap shrink-0"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  Fullscreen
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 flex flex-col max-h-[55vh] lg:max-h-[92vh]">
              <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-[#E4E4E7] shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <GoogleBadgeAvatar
                    name={activeDetailSubmission.uploaderName}
                    photoUrl={activeDetailSubmission.uploaderPhotoUrl}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#111113] truncate">
                      {activeDetailSubmission.uploaderName}
                    </p>
                    <p className="text-[11px] text-[#71717A] tabular-nums">
                      {activeDetailSubmission.mediaType === 'text' ? 'Text' : activeDetailSubmission.mediaType === 'pdf' ? 'PDF' : activeDetailSubmission.mediaType === 'audio' ? 'MP3' : activeDetailSubmission.mediaType === 'video' ? 'Video' : 'Image'}
                      {' · '}
                      {formatFileSize(activeDetailSubmission.fileSize)}
                      {' · '}
                      {formatRelativeTime(activeDetailSubmission.createdAt)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailSubmissionId(null)}
                  aria-label="Close details"
                  className="w-9 h-9 rounded-lg inline-flex items-center justify-center text-[#52525B] hover:bg-[#F4F4F5] hover:text-[#111113] transition-colors shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-6">
                <div className="space-y-2">
                  <h3 className="font-display text-xl font-semibold tracking-tight text-[#111113]">
                    {activeDetailSubmission.title}
                  </h3>
                  {activeDetailSubmission.description && (
                    <p className="text-sm text-[#52525B] leading-relaxed whitespace-pre-wrap">
                      {activeDetailSubmission.description}
                    </p>
                  )}
                </div>

                <CommentThread
                  comments={comments.filter(
                    (c) => c.submissionId === activeDetailSubmission.id,
                  )}
                  user={user}
                  canModerate={isLecturer}
                  onAddComment={(text, parentId, replyToName) =>
                    onAddComment(activeDetailSubmission.id, text, parentId, replyToName)
                  }
                  onDeleteComment={onDeleteComment}
                  onRequestSignIn={onRequestSignIn}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function MoveSubmissionDialog({item,current,targets,onClose,onMove}:{item:MediaSubmission;current:ProjectItem;targets:ProjectItem[];onClose:()=>void;onMove:(slug:string)=>Promise<void>}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const search=useRef<HTMLInputElement>(null);
  const lock=useRef(false);
  const [query,setQuery]=useState('');
  const [selected,setSelected]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const available=targets.filter(p=>p.slug!==item.projectId).sort((a,b)=>a.title.localeCompare(b.title));
  const q=query.trim().toLocaleLowerCase();
  const filtered=available.filter(p=>(p.title+' '+p.slug).toLocaleLowerCase().includes(q));
  const target=available.find(p=>p.slug===selected);
  useEffect(()=>{
    const el=dialog.current;
    if(el&&!el.open){el.showModal();search.current?.focus();}
    return()=>{if(el?.open)el.close();};
  },[]);
  async function submit(){
    if(!target||lock.current)return;
    lock.current=true;setBusy(true);setError('');
    try{await onMove(target.slug);}
    catch(e){setError(e instanceof Error?e.message:'Could not move submission.');lock.current=false;setBusy(false);}
  }
  return <dialog ref={dialog} aria-labelledby="move-submission-heading" onCancel={e=>{e.preventDefault();if(!lock.current)onClose();}}
    className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-[#E4E4E7] bg-white text-[#111113] shadow-2xl backdrop:bg-black/55 p-0">
    <div className="p-5 sm:p-6 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="move-submission-heading" className="font-display text-lg font-semibold">Move submission</h2>
          <p className="text-sm text-[#52525B] break-words mt-1">{item.title} · {item.uploaderName}</p>
          <p className="text-xs text-[#71717A] mt-1">From: {current.title}</p>
        </div>
        <button type="button" disabled={busy} onClick={onClose} aria-label="Close move dialog" className="p-2 rounded-lg hover:bg-[#F4F4F5] disabled:opacity-40"><X className="w-5 h-5" /></button>
      </div>
      <div className="relative">
        <Search className="absolute left-3 top-3 w-4 h-4 text-[#71717A]" />
        <input ref={search} type="search" aria-label="Search projects by title or URL" placeholder="Search projects…" value={query} onChange={e=>setQuery(e.target.value)} disabled={busy}
          className="w-full border border-[#D4D4D8] rounded-lg pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
      </div>
      <fieldset disabled={busy} className="max-h-[min(36vh,280px)] overflow-y-auto border border-[#E4E4E7] rounded-lg">
        <legend className="sr-only">Destination project</legend>
        {filtered.length===0?<p className="p-5 text-sm text-[#71717A]">{available.length?'No matching projects.':'Create another project first.'}</p>:filtered.map(p=>
          <label key={p.slug} className={'flex items-center gap-3 p-3 cursor-pointer border-b last:border-b-0 border-[#E4E4E7] '+(selected===p.slug?'bg-[#EFF6FF]':'hover:bg-[#FAFAFA]')}>
            <input type="radio" name="destination-project" checked={selected===p.slug} onChange={()=>setSelected(p.slug)} className="shrink-0 accent-blue-600" />
            <span className="flex-1 min-w-0"><span className="block text-sm font-medium truncate">{p.title}</span><span className="block text-xs text-[#71717A] truncate">/{p.slug}</span></span>
            {p.hidden && <span className="text-[10px] font-medium text-[#92400E] bg-[#FFFBEB] rounded px-2 py-1 shrink-0">Hidden</span>}
          </label>)}
      </fieldset>
      <p className="text-xs text-[#52525B]">{target?('To: '+target.title+(target.hidden?' · Hidden from students':' · Visible to students')):'Select the destination. Original file and student attribution are preserved.'}</p>
      {error&&<p role="alert" className="text-sm text-[#991B1B]">{error}</p>}
      <div className="flex justify-end gap-2 pt-2">
        <button type="button" onClick={onClose} disabled={busy} className="px-4 py-2 text-sm border border-[#D4D4D8] rounded-lg disabled:opacity-40">Cancel</button>
        <button type="button" onClick={()=>void submit()} disabled={!target||busy} className="px-4 py-2 text-sm font-medium rounded-lg bg-[#1D4ED8] text-white disabled:opacity-40">{busy?'Moving…':'Move submission'}</button>
      </div>
    </div>
  </dialog>;
}

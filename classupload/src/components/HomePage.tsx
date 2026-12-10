import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Check, Copy, Maximize2, Pencil, Plus, Trash2 } from 'lucide-react';
import type { CommentItem, MediaSubmission, ProjectItem } from '../types';
import { sanitizeSlug } from '../lib/classroomStore';
import { AudioFrame, PdfFrame, ResilientImage } from './MediaFrame';
import { Film, Music2, FileText } from 'lucide-react';
import { ProjectVisibilityToggle } from './ProjectVisibilityToggle';

interface HomePageProps {
  mode: 'lecturer' | 'student';
  projects: ProjectItem[];
  submissions: MediaSubmission[];
  comments: CommentItem[];
  onNavigate: (path: string) => void;
  onOpenCreateProject: () => void;
  onEditProject: (project: ProjectItem) => void;
  onDeleteProject: (slug: string) => void;
  visibility?: Record<string, boolean>;
  visibilityDisabled?: boolean;
  onToggleVisibility?: (slug: string) => void;
  onCopyStudentLink: (slug: string) => void;
}

export function HomePage({
  mode,
  projects,
  submissions,
  comments,
  onNavigate,
  onOpenCreateProject,
  onEditProject,
  onDeleteProject,
  visibility = {},
  visibilityDisabled = true,
  onToggleVisibility,
  onCopyStudentLink,
}: HomePageProps) {
  const [confirmDeleteSlug, setConfirmDeleteSlug] = useState<string | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [directSlugInput, setDirectSlugInput] = useState('');

  const isLecturer = mode === 'lecturer';

  function handleCopy(slug: string) {
    onCopyStudentLink(slug);
    setCopiedSlug(slug);
    setTimeout(() => {
      setCopiedSlug((prev) => (prev === slug ? null : prev));
    }, 1800);
  }

  function handleDirectJoin(e: FormEvent) {
    e.preventDefault();
    const cleaned = sanitizeSlug(directSlugInput);
    if (!cleaned) return;
    onNavigate(`/student/${cleaned}`);
  }

  return (
    <main className="max-w-[1280px] mx-auto px-5 sm:px-8 pt-10 sm:pt-14 pb-24 space-y-10">
      {/* Page Header */}
      <section className="pb-8 border-b border-[#E4E4E7] flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-medium text-[#71717A] font-mono">
            {isLecturer ? '/lecturer' : '/student'}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#111113]">
            {isLecturer ? 'Lecturer Projects' : 'Student Projects'}
          </h1>
          <p className="text-sm sm:text-[15px] text-[#52525B] leading-relaxed">
            {isLecturer
              ? 'Create class projects, copy direct student URLs, and watch submitted images, videos, MP3 music and PDF documents in fullscreen.'
              : 'Select a project or enter a project URL name to upload your work and join the discussion.'}
          </p>
        </div>

        {isLecturer ? (
          <button
            type="button"
            onClick={onOpenCreateProject}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#1D4ED8] text-white rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 self-start md:self-auto"
          >
            <Plus className="w-4 h-4" />
            New Project
          </button>
        ) : (
          <form
            onSubmit={handleDirectJoin}
            className="flex items-center gap-2 w-full md:w-auto self-start md:self-auto"
          >
            <div className="flex items-center flex-1 md:w-64 bg-white border border-[#E4E4E7] rounded-lg overflow-hidden focus-within:border-[#1D4ED8] transition-colors">
              <span className="px-2.5 py-2 text-xs font-mono text-[#71717A] bg-[#EFEFEC]/70 border-r border-[#E4E4E7] select-none shrink-0">
                /student/
              </span>
              <input
                type="text"
                value={directSlugInput}
                onChange={(e) => setDirectSlugInput(sanitizeSlug(e.target.value))}
                placeholder="projectname"
                aria-label="Direct project URL name"
                className="w-full px-2.5 py-2 text-xs font-mono bg-transparent focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={!directSlugInput.trim()}
              className="px-4 py-2 text-xs font-medium bg-[#111113] text-white rounded-lg hover:bg-[#27272A] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              Open
            </button>
          </form>
        )}
      </section>

      {/* Quiet Stats Strip */}
      <section className="grid grid-cols-3 border-b border-[#E4E4E7] pb-7 divide-x divide-[#E4E4E7]">
        <div className="pr-4 sm:pr-6">
          <p className="text-xs text-[#71717A]">Projects</p>
          <p className="font-display text-2xl sm:text-[28px] font-semibold text-[#111113] mt-1 tabular-nums">
            {projects.length}
          </p>
        </div>
        <div className="px-4 sm:px-6">
          <p className="text-xs text-[#71717A]">Submissions</p>
          <p className="font-display text-2xl sm:text-[28px] font-semibold text-[#111113] mt-1 tabular-nums">
            {submissions.length}
          </p>
        </div>
        <div className="pl-4 sm:pl-6">
          <p className="text-xs text-[#71717A]">Comments</p>
          <p className="font-display text-2xl sm:text-[28px] font-semibold text-[#111113] mt-1 tabular-nums">
            {comments.length}
          </p>
        </div>
      </section>

      {/* Project Directory */}
      <section>
        {projects.length === 0 ? (
          <div className="bg-white border border-[#E4E4E7] rounded-2xl p-12 sm:p-16 text-center space-y-4">
            <h2 className="font-display text-xl font-semibold text-[#111113]">
              No projects yet
            </h2>
            <p className="text-sm text-[#52525B] max-w-md mx-auto leading-relaxed">
              {isLecturer
                ? 'Create your first AI video project with a title and alphanumeric URL name to generate a shareable /classupload/student/[projectname] link.'
                : 'No published projects yet. New projects will appear here automatically when your lecturer makes them available.'}
            </p>
            {isLecturer && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={onOpenCreateProject}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#1D4ED8] text-white rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  Create First Project
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {projects.map((project) => {
              const projSubs = submissions.filter(
                (s) => s.projectId.toLowerCase() === project.slug.toLowerCase(),
              );
              const projComments = comments.filter(
                (c) => c.projectId.toLowerCase() === project.slug.toLowerCase(),
              );
              const videoCount = projSubs.filter((s) => s.mediaType === 'video').length;
              const imageCount = projSubs.filter((s) => s.mediaType === 'image').length;
              const audioCount = projSubs.filter((s) => s.mediaType === 'audio').length;
              const pdfCount = projSubs.filter((s) => s.mediaType === 'pdf').length;
              const targetPath = isLecturer
                ? `/lecturer/${project.slug}`
                : `/student/${project.slug}`;
              const confirmingDelete = confirmDeleteSlug === project.slug;
              const isCopied = copiedSlug === project.slug;

              return (
                <article
                  key={project.slug}
                  className="group bg-white border border-[#E4E4E7] rounded-2xl overflow-hidden flex flex-col transition-colors hover:border-[#A1A1AA]"
                >
                  <a
                    href={'/classupload' + targetPath}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(targetPath);
                    }}
                    className="relative block w-full aspect-[16/10] overflow-hidden bg-[#111114]"
                  >
                    <ProjectCover project={project} />
                  </a>

                  <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-5">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs text-[#71717A]">
                        <span className="font-mono text-[#52525B] truncate">
                          /student/{project.slug}
                        </span>

                        {isLecturer && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleCopy(project.slug)}
                              aria-label={`Copy student link for ${project.title}`}
                              title="Copy student URL"
                              className="p-1.5 rounded-md text-[#71717A] hover:text-[#1D4ED8] hover:bg-[#EFF6FF] transition-colors"
                            >
                              {isCopied ? (
                                <Check className="w-3.5 h-3.5 text-[#15803D]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => onEditProject(project)}
                              aria-label={`Edit ${project.title}`}
                              title="Edit project"
                              className="p-1.5 rounded-md text-[#71717A] hover:text-[#111113] hover:bg-[#F4F4F5] transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {onToggleVisibility && <ProjectVisibilityToggle compact hidden={visibility[project.slug.toLowerCase()] === true} disabled={visibilityDisabled || typeof visibility[project.slug.toLowerCase()] !== 'boolean'} onToggle={() => onToggleVisibility(project.slug)} />}
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDeleteSlug(confirmingDelete ? null : project.slug)
                              }
                              aria-label={`Delete ${project.title}`}
                              title="Delete project"
                              className="p-1.5 rounded-md text-[#71717A] hover:text-[#DC2626] hover:bg-[#FEE2E2]/50 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      <a
                        href={'/classupload' + targetPath}
                        onClick={(e) => {
                          e.preventDefault();
                          onNavigate(targetPath);
                        }}
                        className="block"
                      >
                        <h2 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-[#111113] group-hover:text-[#1D4ED8] transition-colors">
                          {project.title}
                        </h2>
                      </a>

                      {isLecturer && visibility[project.slug.toLowerCase()] === true && <p className="text-xs font-medium text-[#92400E]">Hidden from students</p>}
                      {project.description && (
                        <p className="text-sm text-[#52525B] leading-relaxed line-clamp-2">
                          {project.description}
                        </p>
                      )}
                    </div>

                    {confirmingDelete ? (
                      <div className="pt-4 border-t border-[#E4E4E7] flex items-center justify-between gap-3 text-xs">
                        <span className="text-[#991B1B] font-medium">Delete this project?</span>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSlug(null)}
                            className="px-2.5 py-1.5 rounded-md border border-[#E4E4E7] text-[#52525B] hover:bg-[#F4F4F5]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteSlug(null);
                              onDeleteProject(project.slug);
                            }}
                            className="px-2.5 py-1.5 rounded-md bg-[#DC2626] text-white hover:bg-[#B91C1C]"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="pt-4 border-t border-[#E4E4E7] flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-xs text-[#71717A] tabular-nums">
                          <span>{projSubs.length} works</span>
                          {(imageCount > 0 || videoCount > 0 || audioCount > 0 || pdfCount > 0) && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                {imageCount} img / {videoCount} vid / {audioCount} mp3 / {pdfCount} pdf
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{projComments.length} comments</span>
                        </div>

                        {isLecturer ? (
                          <a
                            href={`/classupload/lecturer/${project.slug}`}
                            onClick={(e) => {
                              e.preventDefault();
                              onNavigate(`/lecturer/${project.slug}`);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#111113] text-white rounded-lg hover:bg-[#27272A] transition-colors whitespace-nowrap"
                          >
                            <Maximize2 className="w-3.5 h-3.5" />
                            View Works
                          </a>
                        ) : (
                          <a
                            href={`/classupload/student/${project.slug}`}
                            onClick={(e) => {
                              e.preventDefault();
                              onNavigate(`/student/${project.slug}`);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1D4ED8] text-white rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap"
                          >
                            Open
                            <ArrowRight className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}

// Server-selected, size-limited image/video frame. Preserve the configured cover
// when there is no submission or when a preview cannot be decoded.
function ProjectCover({project}:{project:ProjectItem}) {
  const [failedUrl,setFailedUrl]=useState<string|null>(null);
  useEffect(()=>{if(!failedUrl)return;const timer=setTimeout(()=>setFailedUrl(null),10000);return()=>clearTimeout(timer);},[failedUrl]);
  const thumbnail=project.thumbnailUrl && failedUrl!==project.thumbnailUrl ? project.thumbnailUrl : null;
  const cls='w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]';
  return <>
    {thumbnail ? <img key={thumbnail} src={thumbnail} alt={project.title+' submission preview'} loading="lazy" decoding="async" referrerPolicy="no-referrer" className={cls} onError={()=>setFailedUrl(thumbnail)} /> :
      project.thumbnailMediaType==='pdf' ? <PdfFrame title={project.title} /> : project.thumbnailMediaType==='audio' ? <AudioFrame title={project.title} /> : <ResilientImage key={project.coverUrl} src={project.coverUrl} alt={project.title} title={project.title} dark className={cls} />}
    {thumbnail && project.thumbnailMediaType==='pdf' && <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-md bg-black/70 text-white px-2 py-1 text-xs font-medium"><FileText className="w-3.5 h-3.5" /> PDF</span>}
    {thumbnail && project.thumbnailMediaType==='audio' && <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-md bg-black/70 text-white px-2 py-1 text-xs font-medium"><Music2 className="w-3.5 h-3.5" /> MP3</span>}
    {thumbnail && project.thumbnailMediaType==='video' && <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-md bg-black/70 text-white px-2 py-1 text-xs font-medium"><Film className="w-3.5 h-3.5" /> Video</span>}
  </>;
}

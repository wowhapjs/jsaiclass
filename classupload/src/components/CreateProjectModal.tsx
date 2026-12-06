import { useEffect, useState, type FormEvent } from 'react';
import { Check, X } from 'lucide-react';
import type { ProjectItem } from '../types';
import { COVER_PRESETS, SLUG_REGEX, sanitizeSlug } from '../lib/classroomStore';
import { ResilientImage } from './MediaFrame';

interface CreateProjectModalProps {
  open: boolean;
  editingProject: ProjectItem | null;
  existingSlugs: string[];
  saving?: boolean;
  onClose: () => void;
  onSubmit: (data: {
    title: string;
    slug: string;
    description: string;
    coverUrl: string;
  }) => void;
}

export function CreateProjectModal({
  open,
  editingProject,
  existingSlugs,
  saving = false,
  onClose,
  onSubmit,
}: CreateProjectModalProps) {
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [coverUrl, setCoverUrl] = useState<string>(COVER_PRESETS[0].url);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingProject) {
      setTitle(editingProject.title);
      setSlug(editingProject.slug);
      setSlugTouched(true);
      setDescription(editingProject.description);
      setCoverUrl(editingProject.coverUrl || COVER_PRESETS[0].url);
    } else {
      setTitle('');
      setSlug('');
      setSlugTouched(false);
      setDescription('');
      setCoverUrl(COVER_PRESETS[existingSlugs.length % COVER_PRESETS.length].url);
    }
    setError('');
  }, [open, editingProject]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  function handleTitleChange(value: string) {
    setTitle(value);
    if (!slugTouched && !editingProject) {
      setSlug(sanitizeSlug(value));
    }
    if (error) setError('');
  }

  function handleSlugChange(value: string) {
    setSlugTouched(true);
    setSlug(sanitizeSlug(value));
    if (error) setError('');
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    if(saving)return;
    const cleanTitle = title.trim();
    const cleanSlug = sanitizeSlug(slug);

    if (!cleanTitle) {
      setError('Please enter a project title.');
      return;
    }
    if (!cleanSlug || !SLUG_REGEX.test(cleanSlug)) {
      setError('Please enter a project URL name using English letters and numbers only (no spaces).');
      return;
    }

    const isDuplicate = existingSlugs.some(
      (s) =>
        s.toLowerCase() === cleanSlug.toLowerCase() &&
        (!editingProject || s.toLowerCase() !== editingProject.slug.toLowerCase()),
    );
    if (isDuplicate) {
      setError(`The URL name "${cleanSlug}" is already in use. Please choose another.`);
      return;
    }

    onSubmit({
      title: cleanTitle.slice(0, 120),
      slug: cleanSlug,
      description: description.trim().slice(0, 500),
      coverUrl,
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl bg-white border border-[#E4E4E7] rounded-2xl shadow-xl my-auto">
        <div className="flex items-center justify-between px-6 sm:px-7 py-5 border-b border-[#E4E4E7]">
          <div>
            <p className="text-xs text-[#71717A]">Lecturer Console</p>
            <h2
              id="project-modal-title"
              className="font-display text-xl font-semibold tracking-tight text-[#111113] mt-0.5"
            >
              {editingProject ? 'Edit Project' : 'New Project'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 rounded-lg inline-flex items-center justify-center text-[#52525B] hover:bg-[#F4F4F5] hover:text-[#111113] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="p-6 sm:p-7 space-y-5">
          <div>
            <label
              htmlFor="proj-title"
              className="block text-xs font-medium text-[#52525B] mb-1.5"
            >
              Project Title <span className="text-[#DC2626]">*</span>
            </label>
            <input
              id="proj-title"
              type="text"
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              maxLength={120}
              placeholder="e.g. AI Short Film Opening"
              className="w-full px-3.5 py-2.5 text-sm bg-[#F7F7F5] border border-[#E4E4E7] rounded-lg focus:bg-white focus:border-[#1D4ED8] focus:outline-none transition-colors"
              autoFocus
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label htmlFor="proj-slug" className="text-xs font-medium text-[#52525B]">
                Project Name (URL) <span className="text-[#DC2626]">*</span>
              </label>
              <span className="text-[11px] text-[#71717A]">
                Letters &amp; numbers only, no spaces
              </span>
            </div>
            <div className="flex items-center bg-[#F7F7F5] border border-[#E4E4E7] rounded-lg overflow-hidden focus-within:bg-white focus-within:border-[#1D4ED8] transition-colors">
              <span className="px-3 py-2.5 text-xs font-mono text-[#71717A] border-r border-[#E4E4E7] bg-[#EFEFEC]/70 select-none shrink-0">
                /student/
              </span>
              <input
                id="proj-slug"
                type="text"
                value={slug}
                onChange={(e) => handleSlugChange(e.target.value)}
                disabled={Boolean(editingProject)}
                maxLength={64}
                placeholder="aishortfilm01"
                className="w-full px-3 py-2.5 text-sm font-mono bg-transparent focus:outline-none disabled:text-[#71717A] disabled:cursor-not-allowed"
              />
            </div>
            <p className="mt-1.5 text-[11px] text-[#71717A] font-mono truncate">
              {editingProject
                ? 'URL name cannot be changed after creation so existing server uploads stay linked.'
                : `Student link: /classupload/student/${slug || 'projectname'}`}
            </p>
          </div>

          <div>
            <label
              htmlFor="proj-desc"
              className="block text-xs font-medium text-[#52525B] mb-1.5"
            >
              Brief / Notes (optional)
            </label>
            <textarea
              id="proj-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={500}
              placeholder="Optional instructions or prompt guidelines for students."
              className="w-full px-3.5 py-2.5 text-sm bg-[#F7F7F5] border border-[#E4E4E7] rounded-lg focus:bg-white focus:border-[#1D4ED8] focus:outline-none transition-colors resize-none leading-relaxed"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-[#52525B] mb-2">
              Cover Image
            </span>
            <div className="grid grid-cols-4 gap-2.5">
              {COVER_PRESETS.map((preset) => {
                const selected = coverUrl === preset.url;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setCoverUrl(preset.url)}
                    className={`group relative aspect-[4/3] rounded-lg overflow-hidden border-2 transition-all ${
                      selected
                        ? 'border-[#1D4ED8]'
                        : 'border-transparent hover:border-[#A1A1AA]'
                    }`}
                    title={preset.label}
                  >
                    <ResilientImage
                      src={preset.url}
                      alt={preset.label}
                      className="w-full h-full object-cover"
                    />
                    {selected && (
                      <span className="absolute inset-0 bg-[#1D4ED8]/20 flex items-center justify-center">
                        <span className="w-6 h-6 rounded-full bg-[#1D4ED8] text-white inline-flex items-center justify-center">
                          <Check className="w-3.5 h-3.5" />
                        </span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <p className="text-xs font-medium text-[#DC2626]" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#E4E4E7]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#52525B] hover:text-[#111113] hover:bg-[#F4F4F5] rounded-lg transition-colors whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium bg-[#1D4ED8] text-white rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap"
            >
              {editingProject ? 'Save Changes' : 'Create Project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

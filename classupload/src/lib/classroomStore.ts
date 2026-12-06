import type { CommentItem, ProjectItem } from '../types';

export const COVER_PRESETS = [
  {
    id: 'kinetic-city',
    label: 'Blue Hour City',
    url: '/classupload/src/assets/images/project_kinetic_city_1796578120224.jpg',
  },
  {
    id: 'botanical-motion',
    label: 'Macro Dew',
    url: '/classupload/src/assets/images/project_botanical_motion_1796578120916.jpg',
  },
  {
    id: 'paper-architecture',
    label: 'Paper Pavilion',
    url: '/classupload/src/assets/images/project_paper_architecture_1796578121395.jpg',
  },
  {
    id: 'cinema-studio',
    label: 'Screening Room',
    url: '/classupload/src/assets/images/hero_ai_cinema_studio_1796578118310.jpg',
  },
] as const;

export const HERO_IMAGE_URL = '/classupload/src/assets/images/hero_ai_cinema_studio_1796578118310.jpg';

export const STORAGE_KEYS = {
  projects: 'icc_media_class_projects_v2',
  comments: 'icc_media_class_comments_v2',
} as const;

export const SLUG_REGEX = /^[a-zA-Z0-9]{1,64}$/;

export function sanitizeSlug(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9]/g, '').toLowerCase().slice(0, 64);
}

function safeParseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadProjects(): ProjectItem[] {
  const raw = localStorage.getItem(STORAGE_KEYS.projects);
  if (!raw) return [];
  const parsed = safeParseJson<ProjectItem[]>(raw, []);
  return Array.isArray(parsed)
    ? parsed.filter((p) => p && typeof p.slug === 'string' && SLUG_REGEX.test(p.slug))
    : [];
}

export function saveProjects(projects: ProjectItem[]): void {
  localStorage.setItem(STORAGE_KEYS.projects, JSON.stringify(projects));
}

export function loadComments(): CommentItem[] {
  const raw = localStorage.getItem(STORAGE_KEYS.comments);
  if (!raw) return [];
  const parsed = safeParseJson<CommentItem[]>(raw, []);
  return Array.isArray(parsed) ? parsed : [];
}

export function saveComments(comments: CommentItem[]): void {
  localStorage.setItem(STORAGE_KEYS.comments, JSON.stringify(comments));
}

export function createSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}-${Date.now().toString(36)}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatRelativeTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  if (diff < 60_000) return 'Just now';
  if (diff < 3_600_000) {
    const mins = Math.floor(diff / 60_000);
    return `${mins}m ago`;
  }
  if (diff < 86_400_000) {
    const hrs = Math.floor(diff / 3_600_000);
    return `${hrs}h ago`;
  }
  if (diff < 7 * 86_400_000) {
    const days = Math.floor(diff / 86_400_000);
    return `${days}d ago`;
  }
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(timestamp));
}

export type SiteSection = 'portal' | 'lecturer' | 'student';
export type MediaType = 'image' | 'video' | 'audio' | 'pdf' | 'text';
export type SubmissionSource = 'server';

export interface AuthUser {
  uid: string;
  displayName: string;
  photoURL: string;
  email: string;
  emailVerified: boolean;
}

export interface ProjectItem {
  /** Alphanumeric URL slug without spaces (used as projectId and /student/[slug]) */
  slug: string;
  title: string;
  description: string;
  coverUrl: string;
  createdAt: number;
  createdByName: string;
  hidden?: boolean;
  thumbnailUrl?: string | null;
  thumbnailMediaType?: MediaType | null;
}

export interface MediaSubmission {
  id: string;
  projectId: string;
  title: string;
  description: string;
  mediaType: MediaType;
  mediaUrl: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  uploaderUid: string;
  uploaderName: string;
  uploaderPhotoUrl: string;
  createdAt: number;
  source: SubmissionSource;
  recommendedByMe?: boolean;
  recommendationCount?: number;
}

export interface CommentItem {
  id: string;
  projectId: string;
  submissionId: string;
  parentId: string | null;
  replyToName?: string;
  text: string;
  authorUid: string;
  authorName: string;
  authorPhotoUrl: string;
  createdAt: number;
}

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'neutral' | 'success' | 'error';
}

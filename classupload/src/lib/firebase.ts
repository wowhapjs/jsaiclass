import { getApp, getApps, initializeApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { AuthUser } from '../types';
const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
export const BLUEPRINT_LIMITS = {
  idMax: 128,
  idPattern: /^[a-zA-Z0-9_-]+$/,
  titleMax: 140,
  descriptionMax: 1000,
  fileNameMax: 255,
  uploaderNameMax: 120,
  urlMax: 2048,
  photoUrlMax: 1024,
  imageMaxBytes: 30 * 1024 * 1024, // 30MB
  videoMaxBytes: 200 * 1024 * 1024, // 200MB
  audioMaxBytes: 50 * 1024 * 1024, // 50MB
  pdfMaxBytes: 50 * 1024 * 1024, // 50MB
} as const;

export function mapFirebaseUser(user: User | null): AuthUser | null {
  if (!user) return null;
  const fallbackName = user.email ? user.email.split('@')[0] : 'Google User';
  return {
    uid: user.uid,
    displayName: (user.displayName || fallbackName).trim().slice(0, BLUEPRINT_LIMITS.uploaderNameMax),
    photoURL: (user.photoURL || '').slice(0, BLUEPRINT_LIMITS.photoUrlMax),
    email: user.email || '',
    emailVerified: user.emailVerified,
  };
}

export function subscribeAuth(callback: (user: AuthUser | null) => void): () => void {
  return onAuthStateChanged(auth, (firebaseUser) => callback(mapFirebaseUser(firebaseUser)));
}

export async function signInWithGoogle(): Promise<AuthUser> {
  const result = await signInWithPopup(auth, googleProvider);
  // Refresh the ID token for the site upload API.
  await result.user.getIdToken(true);
  const mapped = mapFirebaseUser(result.user);
  if (!mapped) {
    throw new Error('Could not retrieve your Google profile.');
  }
  return mapped;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}


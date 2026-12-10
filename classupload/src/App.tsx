/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type {
  AuthUser,
  CommentItem,
  MediaSubmission,
  ProjectItem,
  SiteSection,
  ToastMessage,
} from './types';
import {
  SLUG_REGEX,
  STORAGE_KEYS,
  createSafeId,
  loadComments,
  loadProjects,
  saveComments,
} from './lib/classroomStore';
import {
  auth,
  signInWithGoogle,
  signOutUser,
  subscribeAuth,
} from './lib/firebase';
import { deleteServerMediaUpload, subscribeServerMediaUploads, clearMediaSession, updateProjectVisibility, subscribeServerProjects, saveServerProject, deleteServerProject, moveServerSubmission, downloadProjectArchive, recommendSubmission } from './lib/serverMedia';
const BASE = '/classupload';
const stripBase = (path: string) => path === BASE || path === BASE + '/' ? '/' : path.startsWith(BASE + '/') ? path.slice(BASE.length) : path;

import { ErrorBoundary } from './components/ErrorBoundary';
import { TopBar } from './components/TopBar';
import { PortalPage } from './components/PortalPage';
import { HomePage } from './components/HomePage';
import { ProjectDetailPage } from './components/ProjectDetailPage';
import { CreateProjectModal } from './components/CreateProjectModal';
import { FullscreenCinemaViewer } from './components/FullscreenCinemaViewer';

type ParsedRoute =
  | { kind: 'portal' }
  | { kind: 'lecturer-home' }
  | { kind: 'lecturer-project'; slug: string }
  | { kind: 'student-home' }
  | { kind: 'student-project'; slug: string }
  | { kind: 'not-found'; rawPath: string };

function normalizePathname(raw: string): string {
  const withoutTrailing = raw.replace(/\/+$/, '');
  return withoutTrailing === '' ? '/' : withoutTrailing;
}

function parseRoute(pathname: string): ParsedRoute {
  const clean = normalizePathname(pathname);
  if (clean === '/') return { kind: 'portal' };

  const parts = clean.slice(1).split('/');
  if (parts[0] === 'lecturer') {
    if (parts.length === 1) return { kind: 'lecturer-home' };
    if (parts.length === 2 && SLUG_REGEX.test(parts[1])) {
      return { kind: 'lecturer-project', slug: parts[1].toLowerCase() };
    }
  }
  if (parts[0] === 'student') {
    if (parts.length === 1) return { kind: 'student-home' };
    if (parts.length === 2 && SLUG_REGEX.test(parts[1])) {
      return { kind: 'student-project', slug: parts[1].toLowerCase() };
    }
  }
  return { kind: 'not-found', rawPath: clean };
}

function AppContent() {
  // Real URL path routing
  const [pathname, setPathname] = useState<string>(() =>
    normalizePathname(stripBase(window.location.pathname)),
  );

  // Firebase Authentication state (Google login)
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);

  // Site-backed image/video uploads
  const [serverSubmissions, setServerSubmissions] = useState<MediaSubmission[]>([]);
  const [serverLoading, setServerLoading] = useState(false);
  const recommendLock=useRef(false);
  const [recommendationBusy,setRecommendationBusy]=useState(false);

  // Project catalog is server-owned; old browser storage is retained for one-way import.
  const [catalogSnapshot,setCatalogSnapshot]=useState<{scope:string;items:ProjectItem[]}|null>(null);
  const [comments, setComments] = useState<CommentItem[]>(() => loadComments());

  // Modals & fullscreen cinema viewer
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectItem | null>(null);
  const [cinemaState, setCinemaState] = useState<{
    open: boolean;
    initialIndex: number;
    autoFullscreen: boolean;
  }>({ open: false, initialIndex: 0, autoFullscreen: false });

  // Non-blocking toast messages
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((text: string, tone: ToastMessage['tone'] = 'neutral') => {
    const id = createSafeId('toast');
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const navigate = useCallback((nextPath: string) => {
    const normalized = normalizePathname(nextPath);
    if (window.location.pathname !== BASE + normalized) {
      window.history.pushState({}, '', BASE + normalized);
    }
    setPathname(normalized);
    setCinemaState({ open: false, initialIndex: 0, autoFullscreen: false });
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  useEffect(() => {
    function handlePopState() {
      setPathname(normalizePathname(stripBase(window.location.pathname)));
      setCinemaState({ open: false, initialIndex: 0, autoFullscreen: false });
    }
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Keep requested document title
  useEffect(() => {
    document.title = 'ICC Media Class - Learning AI Video';
  }, []);

  // Subscribe to Firebase Auth
  useEffect(() => {
    const unsubscribe = subscribeAuth((authUser) => {
      setUser(authUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Subscribe to site media registry when signed in
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid) {
      setServerSubmissions([]);
      setServerLoading(false);
      return;
    }
    setServerLoading(true);
    const unsubscribe = subscribeServerMediaUploads(
      (items) => {
        setServerSubmissions(items);
        setServerLoading(false);
      },
      (err) => {
        setServerLoading(false);
        pushToast(err.message || 'Could not load server uploads.', 'error');
      },
    );
    return unsubscribe;
  }, [authReady, uid, pushToast]);

  // Cross-tab sync for local projects & comments
  useEffect(() => {
    function handleStorage(e: StorageEvent) {
      if (e.key === STORAGE_KEYS.comments) setComments(loadComments());
    }
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const route = useMemo(() => parseRoute(pathname), [pathname]);

  const section: SiteSection =
    route.kind === 'lecturer-home' || route.kind === 'lecturer-project'
      ? 'lecturer'
      : route.kind === 'student-home' || route.kind === 'student-project'
        ? 'student'
        : 'portal';

  const allSubmissions = useMemo(() => [...serverSubmissions].sort((a,b) => b.createdAt-a.createdAt), [serverSubmissions]);

  const activeSlug =
    route.kind === 'lecturer-project' || route.kind === 'student-project' ? route.slug : null;

  const [visibilityError,setVisibilityError]=useState(false);
  const [visibilityBusy,setVisibilityBusy]=useState(false);
  const [visibilityRefresh,setVisibilityRefresh]=useState(0);
  const [importError,setImportError]=useState(false);
  const [importing,setImporting]=useState(false);
  const canToggleVisibility=!!user?.emailVerified && user.email.toLowerCase()==='wowhapjs4@gmail.com' && section==='lecturer';
  const scope=canToggleVisibility?'lecturer:'+uid:'student';
  const visibilityKnown=catalogSnapshot?.scope===scope && !visibilityError;
  const projects=visibilityKnown ? catalogSnapshot.items : [];
  const visibility=Object.fromEntries(projects.map(p=>[p.slug,!!p.hidden]));
  const studentProjects=projects.filter(p=>!p.hidden);
  const studentSlugs=new Set(studentProjects.map(p=>p.slug));
  const studentProjectAvailable=!!activeSlug&&visibilityKnown&&studentSlugs.has(activeSlug);
  const studentSubmissions=allSubmissions.filter(s=>studentSlugs.has(s.projectId));
  // Comments remain browser-local; derive project membership from the stable submission ID.
  const submissionProjectMap=new Map(allSubmissions.map(s=>[s.id,s.projectId]));
  const mappedComments=comments.flatMap(c=>{
    const projectId=submissionProjectMap.get(c.submissionId);
    return projectId?[{...c,projectId}]:[];
  });
  const studentComments=mappedComments.filter(c=>studentSlugs.has(c.projectId));
  const activeProject=activeSlug ? projects.find(p=>p.slug===activeSlug)||null : null;
  const isVirtualProject=false;
  const hidden=(slug:string)=>visibility[slug]===true;
  useEffect(()=>{
    if(section==='portal')return;
    setVisibilityError(false);
    return subscribeServerProjects(canToggleVisibility,items=>{setCatalogSnapshot({scope,items});setVisibilityError(false);},()=>setVisibilityError(true));
  },[scope,section,canToggleVisibility,visibilityRefresh]);
  // Import only the authenticated lecturer's legacy browser catalog; never overwrite
  // a server-owned edit or a deleted project. Keep the browser backup intact.
  useEffect(()=>{
    if(!canToggleVisibility)return;
    let active=true;
    async function migrate(){
      setImporting(true);setImportError(false);
      try{
        for(const project of loadProjects()){
          if(!active)return;
          await saveServerProject({...project,slug:project.slug.toLowerCase()},'import');
        }
        if(active)setVisibilityRefresh(v=>v+1);
      }catch{if(active){setImportError(true);pushToast('Legacy project import failed. Refresh to retry.','error');}}
      finally{if(active)setImporting(false);}
    }
    void migrate();
    return()=>{active=false;};
  },[canToggleVisibility,uid,pushToast]);
  async function handleToggleVisibility(slug:string){
    if(!canToggleVisibility||visibilityBusy||!visibilityKnown||typeof visibility[slug]!=='boolean')return;
    const next=!hidden(slug);
    setVisibilityBusy(true);
    try{
      await updateProjectVisibility(slug,next);
      setCatalogSnapshot(prev=>prev?.scope===scope?{scope,items:prev.items.map(p=>p.slug===slug?{...p,hidden:next}:p)}:prev);
      pushToast(next?'Project hidden from students.':'Project visible to students.','success');
    }catch(error){pushToast(error instanceof Error?error.message:'Could not change visibility.','error');}
    finally{setVisibilityBusy(false);setVisibilityRefresh(v=>v+1);}
  }
  function openProjectEditor(project:ProjectItem|null){
    if(!canToggleVisibility){pushToast('Sign in with the lecturer account to manage projects.','error');if(!user)void handleSignIn();return;}
    if(!visibilityKnown||importing){pushToast('Project catalog is syncing. Please try again.');return;}
    setEditingProject(project);setProjectModalOpen(true);
  }

  const activeSubmissions = useMemo(() => {
    if (!activeProject) return [];
    const target = activeProject.slug.toLowerCase();
    return allSubmissions.filter((s) => s.projectId.toLowerCase() === target);
  }, [allSubmissions, activeProject]);

  const activeComments = useMemo(() => {
    if (!activeProject) return [];
    const ids=new Set(activeSubmissions.map(s=>s.id));
    return comments.filter(c=>ids.has(c.submissionId));
  }, [comments, activeProject, activeSubmissions]);

  // Auth handlers
  async function handleSignIn() {
    if (authLoading) return;
    setAuthLoading(true);
    try {
      const signedIn = await signInWithGoogle();
      pushToast(`Signed in as ${signedIn.displayName}.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('popup-closed-by-user') && !msg.includes('cancelled-popup-request')) {
        pushToast('Google sign-in failed. Please allow popups and try again.', 'error');
      }
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleSignOut() {
    try {
      await clearMediaSession();
      await signOutUser();
      pushToast('Signed out.');
    } catch {
      pushToast('Could not sign out. Please try again.', 'error');
    }
  }

  // Copy direct /student/[slug] URL
  async function handleCopyStudentLink(slug: string) {
    const fullUrl = `${window.location.origin}${BASE}/student/${slug}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      pushToast(`Copied ${fullUrl}`, 'success');
    } catch {
      pushToast(`Student link: /classupload/student/${slug}`);
    }
  }

  // All project changes are committed to the server before updating the UI.
  async function handleSaveProject(data:{title:string;slug:string;description:string;coverUrl:string}){
    if(!canToggleVisibility||visibilityBusy||!visibilityKnown||importing)return;
    setVisibilityBusy(true);
    try{
      const item:ProjectItem={...data,slug:data.slug.toLowerCase(),createdAt:editingProject?.createdAt??Date.now(),createdByName:editingProject?.createdByName??user?.displayName??'Lecturer'};
      const saved=await saveServerProject(item,editingProject?'edit':'create');
      if(!saved)throw Error('Project was not saved.');
      setCatalogSnapshot(prev=>prev?.scope===scope?{scope,items:[saved,...prev.items.filter(p=>p.slug!==saved.slug)].sort((a,b)=>b.createdAt-a.createdAt)}:prev);
      setEditingProject(null);setProjectModalOpen(false);
      pushToast(editingProject?'Project updated.':'Project created.','success');
    }catch(error){pushToast(error instanceof Error?error.message:'Could not save project.','error');}
    finally{setVisibilityBusy(false);setVisibilityRefresh(v=>v+1);}
  }
  async function handleDeleteProject(slug:string){
    if(!canToggleVisibility){pushToast('Lecturer account required.','error');return;}
    if(visibilityBusy||!visibilityKnown||importing)return;
    setVisibilityBusy(true);
    try{
      await deleteServerProject(slug);
      setCatalogSnapshot(prev=>prev?.scope===scope?{scope,items:prev.items.filter(p=>p.slug!==slug)}:prev);
      if(activeSlug===slug)navigate('/lecturer');
      pushToast('Project removed from the directory. Existing submissions are retained.','success');
    }catch(error){pushToast(error instanceof Error?error.message:'Could not remove project.','error');}
    finally{setVisibilityBusy(false);setVisibilityRefresh(v=>v+1);}
  }

  // Submission upload & delete
  async function handleRecommend(item:MediaSubmission){
    if(!user||user.uid===item.uploaderUid||recommendLock.current)return;
    const uid=user.uid;recommendLock.current=true;setRecommendationBusy(true);
    try{
      const result=await recommendSubmission(item.projectId,item.recommendedByMe?null:item.id);
      if(auth.currentUser?.uid===uid)setServerSubmissions(prev=>prev.map(s=>s.projectId===item.projectId?{...s,recommendedByMe:s.id===result.submissionId}:s));
    }catch(e){pushToast(e instanceof Error?e.message:'Could not save recommendation.','error');}
    finally{recommendLock.current=false;setRecommendationBusy(false);}
  }
  function handleUploaded(submission: MediaSubmission) {
    setServerSubmissions(prev => [submission, ...prev.filter(s => s.id !== submission.id)]);
    pushToast('Uploaded to class server.', 'success');
  }

  async function handleDeleteSubmission(submission: MediaSubmission) {
    try {
      await deleteServerMediaUpload(submission);
      setServerSubmissions(prev => prev.filter(s => s.id !== submission.id));
      pushToast('Submission removed from class gallery.');
    } catch (error) {
      pushToast(error instanceof Error ? error.message : 'Could not remove submission.', 'error');
    }
  }

  async function handleMoveSubmission(submission:MediaSubmission,to:string){
    if(!canToggleVisibility)throw Error('Lecturer account required.');
    const moved=await moveServerSubmission(submission,to);
    setServerSubmissions(prev=>prev.map(s=>s.id===moved.id?moved:s));
    setVisibilityRefresh(v=>v+1);
    pushToast('Submission moved successfully.','success');
  }
  async function handleDownloadAll(slug:string){
    if(!canToggleVisibility)throw Error('Lecturer account required.');
    const count=await downloadProjectArchive(slug);
    pushToast('ZIP download requested for '+count+' files. Check your browser downloads.','success');
  }

  // Comments & nested replies (stamped with Google avatar & Google name)
  function handleAddComment(
    submissionId: string,
    text: string,
    parentId: string | null,
    replyToName?: string,
  ) {
    if (!user || !activeProject) {
      void handleSignIn();
      return;
    }
    const newComment: CommentItem = {
      id: createSafeId('cmt'),
      projectId: activeProject.slug.toLowerCase(),
      submissionId,
      parentId,
      replyToName,
      text,
      authorUid: user.uid,
      authorName: user.displayName,
      authorPhotoUrl: user.photoURL,
      createdAt: Date.now(),
    };
    const next = [...comments, newComment];
    setComments(next);
    saveComments(next);
  }

  function handleDeleteComment(commentId: string) {
    const next = comments.filter(
      (c) => c.id !== commentId && c.parentId !== commentId,
    );
    setComments(next);
    saveComments(next);
    pushToast('Comment deleted.');
  }

  return (
    <div className="min-h-screen bg-[#F7F7F5] text-[#111113] flex flex-col">
      <TopBar
        section={section}
        currentPath={pathname}
        user={user}
        authReady={authReady}
        authLoading={authLoading}
        onNavigate={navigate}
        onOpenNewProject={
          section === 'lecturer'
            ? () => openProjectEditor(null)
            : undefined
        }
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
      />

      <div className="flex-1">
        {route.kind === 'portal' && <PortalPage onNavigate={navigate} />}

        {section==='lecturer' && importing && <p className="max-w-[1280px] mx-auto px-5 pt-4 text-sm text-[#52525B]">Syncing existing projects to the server…</p>}
        {section==='lecturer' && importError && <p className="max-w-[1280px] mx-auto px-5 pt-4 text-sm text-[#991B1B]">Some existing browser projects could not be imported. Refresh on the original lecturer device to retry.</p>}
        {section!=='portal' && !visibilityKnown && <p className="max-w-[1280px] mx-auto px-5 pt-4 text-sm text-[#52525B]">{visibilityError?'Could not connect to the project catalog. Retrying…':'Loading projects from the server…'}</p>}
        {route.kind === 'lecturer-home' && visibilityKnown && (
          <HomePage
            mode="lecturer"
            projects={projects}
            submissions={allSubmissions}
            comments={mappedComments}
            onNavigate={navigate}
            onOpenCreateProject={() => openProjectEditor(null)}
            onEditProject={openProjectEditor}
            onDeleteProject={(slug)=>void handleDeleteProject(slug)}
            visibility={visibility}
            visibilityDisabled={!canToggleVisibility || !visibilityKnown || visibilityBusy}
            onToggleVisibility={(slug) => void handleToggleVisibility(slug)}
            onCopyStudentLink={(slug) => void handleCopyStudentLink(slug)}
          />
        )}

        {route.kind === 'student-home' && visibilityKnown && (
          <HomePage
            mode="student"
            projects={studentProjects}
            submissions={studentSubmissions}
            comments={studentComments}
            onNavigate={navigate}
            onOpenCreateProject={() => {}}
            onEditProject={() => {}}
            onDeleteProject={() => {}}
            onCopyStudentLink={() => {}}
          />
        )}

        {route.kind==='lecturer-project' && visibilityKnown && !activeProject && <main className="max-w-[1280px] mx-auto px-5 py-24 text-center"><h1 className="text-xl font-semibold">Project unavailable</h1><button type="button" onClick={()=>navigate('/lecturer')} className="mt-4 px-4 py-2 bg-[#111113] text-white rounded-lg">All Projects</button></main>}
        {route.kind === 'lecturer-project' && activeProject && (
          <ProjectDetailPage
            mode="lecturer"
            showRecommendationCounts={canToggleVisibility}
            project={activeProject}
            isVirtualProject={isVirtualProject}
            submissions={activeSubmissions}
            comments={activeComments}
            user={user}
            serverLoading={serverLoading}
            onBack={() => navigate('/lecturer')}
            hiddenFromStudents={hidden(activeProject.slug)}
            visibilityDisabled={!canToggleVisibility || !visibilityKnown || visibilityBusy}
            onToggleVisibility={() => void handleToggleVisibility(activeProject.slug)}
            onEditProject={() => openProjectEditor(activeProject)}
            onCopyStudentLink={() => void handleCopyStudentLink(activeProject.slug)}
            moveTargets={canToggleVisibility ? projects : undefined}
            onMoveSubmission={canToggleVisibility ? handleMoveSubmission : undefined}
            onDownloadAll={canToggleVisibility ? () => handleDownloadAll(activeProject.slug) : undefined}
            onRequestSignIn={() => void handleSignIn()}
            onUploaded={handleUploaded}
            onRecommend={handleRecommend}
            recommendationBusy={recommendationBusy}
            onDeleteSubmission={(sub) => void handleDeleteSubmission(sub)}
            onOpenCinema={(initialIndex, autoFullscreen) =>
              setCinemaState({ open: true, initialIndex, autoFullscreen })
            }
            onAddComment={handleAddComment}
            onDeleteComment={handleDeleteComment}
          />
        )}

        {route.kind === 'student-project' && !studentProjectAvailable && (
          <main className="max-w-[1280px] mx-auto px-5 py-24 text-center space-y-4">
            <h1 className="font-display text-2xl font-semibold">{visibilityKnown ? 'Project unavailable' : visibilityError ? 'Could not check project availability' : 'Checking project availability…'}</h1>
            <p className="text-sm text-[#52525B]">{visibilityKnown ? 'This project is not currently open to students.' : 'Please refresh or try again shortly.'}</p>
            <button type="button" onClick={() => navigate('/student')} className="px-4 py-2 text-sm rounded-lg bg-[#111113] text-white">All Projects</button>
          </main>
        )}
        {route.kind === 'student-project' && activeProject && studentProjectAvailable && (
          <ProjectDetailPage
            mode="student"
            project={activeProject}
            isVirtualProject={isVirtualProject}
            submissions={activeSubmissions}
            comments={activeComments}
            user={user}
            serverLoading={serverLoading}
            onBack={() => navigate('/student')}
            onRequestSignIn={() => void handleSignIn()}
            onUploaded={handleUploaded}
            onRecommend={handleRecommend}
            recommendationBusy={recommendationBusy}
            onDeleteSubmission={(sub) => void handleDeleteSubmission(sub)}
            onOpenCinema={(initialIndex, autoFullscreen) =>
              setCinemaState({ open: true, initialIndex, autoFullscreen })
            }
            onAddComment={handleAddComment}
            onDeleteComment={handleDeleteComment}
          />
        )}

        {route.kind === 'not-found' && (
          <main className="max-w-[1280px] mx-auto px-5 sm:px-8 py-24 text-center space-y-5">
            <p className="font-mono text-xs text-[#71717A]">{route.rawPath}</p>
            <h1 className="font-display text-3xl font-semibold text-[#111113]">
              Page not found
            </h1>
            <p className="text-sm text-[#52525B] max-w-md mx-auto">
              Project URL names must contain only English letters and numbers with no spaces.
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => navigate('/student')}
                className="px-4 py-2 text-sm font-medium bg-[#1D4ED8] text-white rounded-lg hover:bg-[#1E40AF] transition-colors"
              >
                Student Site
              </button>
              <button
                type="button"
                onClick={() => navigate('/lecturer')}
                className="px-4 py-2 text-sm font-medium border border-[#D4D4D8] bg-white text-[#111113] rounded-lg hover:bg-[#EFEFEC] transition-colors"
              >
                Lecturer Site
              </button>
            </div>
          </main>
        )}
      </div>

      <footer className="border-t border-[#E4E4E7] bg-[#F7F7F5]">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-7 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#71717A]">
          <p className="font-medium text-[#52525B]">ICC Media Class — Learning AI Video</p>
          <p>
            {section === 'student'
              ? 'Student Portal · Google Sign-In & Media Upload via Class Server'
              : section === 'lecturer'
                ? 'Lecturer Console · Fullscreen Screening'
                : 'Firebase Authentication · Class Server Storage'}
          </p>
        </div>
      </footer>

      {/* Lecturer Project Create / Edit Modal */}
      {section === 'lecturer' && (
        <CreateProjectModal
          open={projectModalOpen}
          editingProject={editingProject}
          existingSlugs={projects.map((p) => p.slug)}
          onClose={() => {
            setProjectModalOpen(false);
            setEditingProject(null);
          }}
          saving={visibilityBusy}
          onSubmit={(data)=>void handleSaveProject(data)}
        />
      )}

      {/* Fullscreen Cinema Screening Viewer */}
      {cinemaState.open && activeProject && activeSubmissions.length > 0 && (section !== 'student' || studentProjectAvailable) && (
        <FullscreenCinemaViewer
          submissions={activeSubmissions}
          initialIndex={cinemaState.initialIndex}
          autoRequestFullscreen={cinemaState.autoFullscreen}
          projectTitle={activeProject.title}
          allComments={activeComments}
          user={user}
          canModerate={section === 'lecturer'}
          showRecommendationCounts={canToggleVisibility}
          onRecommend={handleRecommend}
          recommendationBusy={recommendationBusy}
          onAddComment={handleAddComment}
          onDeleteComment={handleDeleteComment}
          onRequestSignIn={() => void handleSignIn()}
          onClose={() =>
            setCinemaState({ open: false, initialIndex: 0, autoFullscreen: false })
          }
        />
      )}

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-xs font-medium shadow-lg border ${
                toast.tone === 'error'
                  ? 'bg-[#7F1D1D] text-white border-[#991B1B]'
                  : 'bg-[#111113] text-white border-[#27272A]'
              }`}
            >
              <span className="break-all">{toast.text}</span>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
                aria-label="Dismiss notification"
                className="text-white/70 hover:text-white shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}

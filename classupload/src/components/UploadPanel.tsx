import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  Film,
  Music2,
  FileText,
  Type,
  Image as ImageIcon,
  Upload,
  X,
} from 'lucide-react';
import type { AuthUser, MediaSubmission, MediaType } from '../types';
import { BLUEPRINT_LIMITS } from '../lib/firebase';
import { startServerMediaUpload, type ServerUploadHandle } from '../lib/serverMedia';
import { createSafeId, formatFileSize } from '../lib/classroomStore';
import { GoogleBadgeAvatar, GoogleLogoSvg } from './GoogleBadgeAvatar';
import { AudioFrame, PdfFrame } from './MediaFrame';

interface UploadPanelProps {
  projectId: string;
  user: AuthUser | null;
  onRequestSignIn: () => void;
  onUploaded: (submission: MediaSubmission) => void;
}

export function UploadPanel({
  projectId,
  user,
  onRequestSignIn,
  onUploaded,
}: UploadPanelProps) {
  const [mediaType, setMediaType] = useState<MediaType>('image');
  const [prompt,setPrompt]=useState('');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [mediaMeta, setMediaMeta] = useState<string>('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dragActive, setDragActive] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [transferred, setTransferred] = useState(0);
  const [errorMessage, setErrorMessage] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadHandleRef = useRef<ServerUploadHandle | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (uploadHandleRef.current) uploadHandleRef.current.cancel();
    };
  }, [previewUrl]);

  function clearSelectedFile() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl('');
    setMediaMeta('');
    setErrorMessage('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleSwitchMediaType(next: MediaType) {
    if (next === mediaType || uploading) return;
    setMediaType(next);
    clearSelectedFile();
  }

  function acceptFile(candidate: File) {
    setErrorMessage('');

    const isImg = ['image/jpeg','image/png','image/webp','image/gif'].includes(candidate.type);
    const isVid = ['video/mp4','video/webm','video/quicktime'].includes(candidate.type);

    const isMp3 = /\.mp3$/i.test(candidate.name) && ['audio/mpeg','audio/mp3','audio/x-mp3','audio/mpeg3','application/octet-stream',''].includes(candidate.type);
    const isPdf = /\.pdf$/i.test(candidate.name) && ['application/pdf','application/x-pdf','application/octet-stream',''].includes(candidate.type);
    if (!isImg && !isVid && !isMp3 && !isPdf) {
      setErrorMessage('Please choose an image (JPG, PNG, WebP, GIF), video (MP4, WebM, MOV), MP3 audio, or PDF document.');
      return;
    }

    const effectiveType: MediaType = isPdf ? 'pdf' : isMp3 ? 'audio' : isVid ? 'video' : 'image';
    const limitBytes = effectiveType === 'pdf' ? BLUEPRINT_LIMITS.pdfMaxBytes : effectiveType === 'audio' ? BLUEPRINT_LIMITS.audioMaxBytes : effectiveType === 'video' ? BLUEPRINT_LIMITS.videoMaxBytes : BLUEPRINT_LIMITS.imageMaxBytes;

    if (candidate.size > limitBytes) {
      setErrorMessage(
        `File is too large (${formatFileSize(candidate.size)}). Maximum allowed size is ${formatFileSize(limitBytes)}.`,
      );
      return;
    }

    if (effectiveType !== mediaType) setMediaType(effectiveType);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const objectUrl = URL.createObjectURL(isPdf && candidate.type!=='application/pdf' ? new Blob([candidate],{type:'application/pdf'}) : isMp3 && candidate.type!=='audio/mpeg' ? new Blob([candidate],{type:'audio/mpeg'}) : candidate);
    setFile(candidate);
    setPreviewUrl(objectUrl);
    setMediaMeta('');

    if (!title.trim()) {
      const baseName = candidate.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
      setTitle(baseName.slice(0, BLUEPRINT_LIMITS.titleMax));
    }
  }

  function handleInputChange(e: ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    if (picked) acceptFile(picked);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) acceptFile(dropped);
  }

  async function runServerUpload() {
    if (!user) {
      onRequestSignIn();
      return;
    }
    if (mediaType==='text'&&!prompt.trim()){setErrorMessage('Enter your prompt or text.');return;}
    const uploadFile=mediaType==='text'?new File([prompt],'prompt.txt',{type:'text/plain'}):file;
    if (!uploadFile) {
      setErrorMessage(`Please select ${mediaType === 'pdf' ? 'a PDF' : mediaType === 'audio' ? 'an MP3 audio' : mediaType === 'video' ? 'a video' : 'an image'} file to upload.`);
      return;
    }
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMessage('Please enter a title for your work.');
      return;
    }

    setUploading(true);
    setProgress(0);
    setTransferred(0);
    setErrorMessage('');

    const uploadId = createSafeId('media');
    const handle = startServerMediaUpload({
      projectId,
      file:uploadFile,
      mediaType,
      title: cleanTitle,
      description: description.trim(),
      user,
      uploadId,
      onProgress: (p) => {
        setProgress(p.percent);
        setTransferred(p.bytesTransferred);
      },
    });
    uploadHandleRef.current = handle;

    try {
      const submission = await handle.promise;
      uploadHandleRef.current = null;
      setUploading(false);
      setTitle('');
      setDescription('');
      setPrompt('');
      clearSelectedFile();
      onUploaded(submission);
    } catch (err) {
      uploadHandleRef.current = null;
      setUploading(false);
      setErrorMessage(err instanceof Error ? err.message : 'Upload failed.');
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void runServerUpload();
  }

  function handleCancelUpload() {
    if (uploadHandleRef.current) {
      uploadHandleRef.current.cancel();
      uploadHandleRef.current = null;
    }
    setUploading(false);
    setProgress(0);
  }

  const acceptAttr =
    mediaType === 'video'
      ? 'video/mp4,video/webm,video/quicktime'
      : mediaType === 'pdf' ? '.pdf,application/pdf' : mediaType === 'audio' ? '.mp3,audio/mpeg,audio/mp3' : 'image/jpeg,image/png,image/webp,image/gif';

  return (
    <section
      id="student-upload-studio"
      className="bg-white border border-[#E4E4E7] rounded-2xl p-4 sm:p-8"
    >
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#E4E4E7]">
        <div>
          <p className="text-xs text-[#71717A]">Class Server</p>
          <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[#111113] mt-1">
            Upload Your Work
          </h2>
          <p className="text-sm text-[#52525B] mt-1">
            Submit an image, video, MP3, PDF or text-only AI prompt.
          </p>
        </div>

        <div
          className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#EFEFEC] rounded-lg self-start md:self-auto"
          role="tablist"
          aria-label="Select media type"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mediaType === 'image'}
            disabled={uploading}
            onClick={() => handleSwitchMediaType('image')}
            className={`inline-flex items-center gap-1.5 px-3.5 min-h-11 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              mediaType === 'image'
                ? 'bg-white text-[#111113] shadow-xs'
                : 'text-[#52525B] hover:text-[#111113]'
            } disabled:opacity-40`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            Image
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mediaType === 'video'}
            disabled={uploading}
            onClick={() => handleSwitchMediaType('video')}
            className={`inline-flex items-center gap-1.5 px-3.5 min-h-11 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              mediaType === 'video'
                ? 'bg-white text-[#111113] shadow-xs'
                : 'text-[#52525B] hover:text-[#111113]'
            } disabled:opacity-40`}
          >
            <Film className="w-3.5 h-3.5" />
            Video
          </button>
          <button type="button" role="tab" aria-selected={mediaType==='audio'} disabled={uploading} onClick={()=>handleSwitchMediaType('audio')}
            className={`inline-flex items-center gap-1.5 px-3.5 min-h-11 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${mediaType==='audio'?'bg-white text-[#111113] shadow-xs':'text-[#52525B] hover:text-[#111113]'} disabled:opacity-40`}>
            <Music2 className="w-3.5 h-3.5" /> MP3
          </button>
          <button type="button" role="tab" aria-selected={mediaType==='pdf'} disabled={uploading} onClick={()=>handleSwitchMediaType('pdf')}
            className={`inline-flex items-center gap-1.5 px-3.5 min-h-11 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${mediaType==='pdf'?'bg-white text-[#111113] shadow-xs':'text-[#52525B] hover:text-[#111113]'} disabled:opacity-40`}>
            <FileText className="w-3.5 h-3.5" /> PDF
          </button>
          <button type="button" role="tab" aria-selected={mediaType==='text'} disabled={uploading} onClick={()=>handleSwitchMediaType('text')} className={`inline-flex items-center gap-1.5 px-3.5 min-h-11 text-xs font-medium rounded-md transition-colors ${mediaType==='text'?'bg-white text-[#111113] shadow-xs':'text-[#52525B] hover:text-[#111113]'}`}><Type className="w-4 h-4"/> Text / Prompt</button>
        </div>
      </div>

      {!user ? (
        <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5 p-6 bg-[#F7F7F5] rounded-xl border border-[#E4E4E7]">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[#111113]">
              Sign in with Google to upload
            </p>
            <p className="text-xs text-[#52525B] leading-relaxed">
              Any Google account can upload. Signing in attaches your Google profile photo and name
              to your submission and comments.
            </p>
          </div>
          <button
            type="button"
            onClick={onRequestSignIn}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#111113] text-white rounded-lg hover:bg-[#27272A] transition-colors whitespace-nowrap shrink-0"
          >
            <span className="w-4 h-4 rounded-full bg-white p-[2px] inline-flex items-center justify-center">
              <GoogleLogoSvg className="w-full h-full" />
            </span>
            Sign in with Google
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Dropzone & live preview */}
          <div className="lg:col-span-6">
            {mediaType==='text' ? <div className="space-y-2">
              <label htmlFor="upload-prompt" className="text-sm font-semibold text-[#111113]">Prompt / Text <span className="text-red-600">*</span></label>
              <textarea id="upload-prompt" rows={10} value={prompt} onChange={e=>setPrompt(e.target.value)} disabled={uploading} maxLength={20000} placeholder="Paste or type your AI prompt here. No attachment needed." className="w-full min-h-[220px] resize-y p-3 text-base leading-relaxed bg-[#F7F7F5] border border-[#E4E4E7] rounded-xl focus:border-[#1D4ED8] focus:outline-none"/>
              <p className="text-xs text-[#71717A] text-right">{prompt.length.toLocaleString()} / 20,000</p>
            </div> : <>
            <input
              ref={fileInputRef}
              type="file"
              accept={acceptAttr}
              onChange={handleInputChange}
              className="hidden"
              disabled={uploading}
            />

            {!file ? (
              <div
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                className={`aspect-[16/10] rounded-xl border border-dashed flex flex-col items-center justify-center p-6 text-center transition-colors cursor-pointer ${
                  dragActive
                    ? 'border-[#1D4ED8] bg-[#EFF6FF]'
                    : 'border-[#D4D4D8] bg-[#F7F7F5] hover:border-[#71717A] hover:bg-[#EFEFEC]/60'
                }`}
              >
                <div className="w-11 h-11 rounded-full bg-white border border-[#E4E4E7] flex items-center justify-center text-[#111113] mb-3.5">
                  {mediaType === 'pdf' ? <FileText className="w-5 h-5" strokeWidth={1.6} /> : mediaType === 'audio' ? <Music2 className="w-5 h-5" strokeWidth={1.6} /> : mediaType === 'video' ? (
                    <Film className="w-5 h-5" strokeWidth={1.6} />
                  ) : (
                    <ImageIcon className="w-5 h-5" strokeWidth={1.6} />
                  )}
                </div>
                <p className="text-sm font-medium text-[#111113]">
                  {mediaType === 'video'
                    ? 'Drag & drop a video file, or click to browse'
                    : mediaType === 'pdf' ? 'Drag & drop a PDF file, or click to browse' : mediaType === 'audio' ? 'Drag & drop an MP3 file, or click to browse' : 'Drag & drop an image file, or click to browse'}
                </p>
                <p className="text-xs text-[#71717A] mt-1.5 tabular-nums">
                  {mediaType === 'video'
                    ? 'MP4, WebM, MOV · Max 200 MB'
                    : mediaType === 'pdf' ? 'PDF · Max 50 MB · No password protection' : mediaType === 'audio' ? 'MP3 · Max 50 MB' : 'JPG, PNG, WebP, GIF · Max 30 MB'}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="relative aspect-[16/10] rounded-xl overflow-hidden bg-[#050505] border border-[#E4E4E7]">
                  {mediaType === 'pdf' ? <PdfFrame key={previewUrl} src={previewUrl} title={file.name} /> : mediaType === 'audio' ? <AudioFrame src={previewUrl} title={file.name} onDuration={duration=>{if(Number.isFinite(duration)){const secs=Math.round(duration);setMediaMeta(Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0'));}}} /> : mediaType === 'video' ? (
                    <video
                      src={previewUrl}
                      controls
                      playsInline
                      preload="metadata"
                      onLoadedMetadata={(e) => {
                        const v = e.currentTarget;
                        const secs = Math.round(v.duration);
                        const mins = Math.floor(secs / 60);
                        const rem = String(secs % 60).padStart(2, '0');
                        setMediaMeta(`${v.videoWidth}×${v.videoHeight} · ${mins}:${rem}`);
                      }}
                      className="w-full h-full object-contain bg-black"
                    />
                  ) : (
                    <img
                      src={previewUrl}
                      alt="Upload preview"
                      onLoad={(e) => {
                        const img = e.currentTarget;
                        setMediaMeta(`${img.naturalWidth}×${img.naturalHeight}`);
                      }}
                      className="w-full h-full object-contain bg-[#111114]"
                    />
                  )}

                  {!uploading && (
                    <button
                      type="button"
                      onClick={clearSelectedFile}
                      aria-label="Remove selected file"
                      className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/70 text-white hover:bg-black inline-flex items-center justify-center transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 text-xs text-[#52525B] px-0.5">
                  <span className="truncate font-medium text-[#111113]">{file.name}</span>
                  <span className="shrink-0 tabular-nums text-[#71717A]">
                    {mediaType === 'pdf' ? 'PDF' : mediaType === 'audio' ? 'MP3' : mediaType === 'video' ? 'Video' : 'Image'}
                    {' · '}
                    {formatFileSize(file.size)}
                    {mediaMeta ? ` · ${mediaMeta}` : ''}
                  </span>
                </div>
              </div>
            )}
            </>}
          </div>

          {/* Right: Metadata inputs & submit */}
          <div className="lg:col-span-6 space-y-4">
            <div className="flex items-center gap-2.5 text-xs text-[#52525B]">
              <GoogleBadgeAvatar name={user.displayName} photoUrl={user.photoURL} size="xs" />
              <span>
                Submitting as <strong className="text-[#111113] font-medium">{user.displayName}</strong>
              </span>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="upload-title" className="text-xs font-medium text-[#52525B]">
                  Title <span className="text-[#DC2626]">*</span>
                </label>
                <span className="text-[11px] text-[#71717A] tabular-nums">
                  {title.length} / {BLUEPRINT_LIMITS.titleMax}
                </span>
              </div>
              <input
                id="upload-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={BLUEPRINT_LIMITS.titleMax}
                disabled={uploading}
                placeholder="e.g. Rainy City Night Tracking Shot"
                className="w-full px-3.5 py-2.5 text-sm bg-[#F7F7F5] border border-[#E4E4E7] rounded-lg focus:bg-white focus:border-[#1D4ED8] focus:outline-none transition-colors disabled:opacity-60"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="upload-desc" className="text-xs font-medium text-[#52525B]">
                  Notes / AI Prompt (optional)
                </label>
                <span className="text-[11px] text-[#71717A] tabular-nums">
                  {description.length} / {BLUEPRINT_LIMITS.descriptionMax}
                </span>
              </div>
              <textarea
                id="upload-desc"
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={BLUEPRINT_LIMITS.descriptionMax}
                disabled={uploading}
                placeholder="Share the AI tool, prompt keywords, or camera direction you used."
                className="w-full px-3.5 py-2.5 text-sm bg-[#F7F7F5] border border-[#E4E4E7] rounded-lg focus:bg-white focus:border-[#1D4ED8] focus:outline-none transition-colors resize-none leading-relaxed disabled:opacity-60"
              />
            </div>

            {uploading && (
              <div className="space-y-2 p-3.5 rounded-xl bg-[#F7F7F5] border border-[#E4E4E7]">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#111113]">Uploading to Class Server...</span>
                  <span className="font-mono tabular-nums text-[#52525B]">
                    {progress}% ({formatFileSize(transferred)} / {formatFileSize(mediaType==='text'?new TextEncoder().encode(prompt).length:file?.size || 0)})
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#E4E4E7] overflow-hidden">
                  <div
                    className="h-full bg-[#1D4ED8] transition-all duration-150"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] leading-relaxed"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-1">
              {uploading ? (
                <button
                  type="button"
                  onClick={handleCancelUpload}
                  className="px-4 py-2.5 text-sm font-medium border border-[#E4E4E7] text-[#111113] rounded-lg hover:bg-[#F4F4F5] transition-colors whitespace-nowrap"
                >
                  Cancel Upload
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={(mediaType==='text'?!prompt.trim():!file) || !title.trim()}
                  className="inline-flex items-center gap-2 px-5 min-h-11 py-2.5 text-sm font-medium bg-[#1D4ED8] text-white rounded-lg hover:bg-[#1E40AF] disabled:opacity-40 transition-colors whitespace-nowrap"
                >
                  <Upload className="w-4 h-4" />
                  Upload {mediaType === 'text' ? 'Text' : mediaType === 'pdf' ? 'PDF' : mediaType === 'audio' ? 'MP3' : mediaType === 'video' ? 'Video' : 'Image'}
                </button>
              )}
            </div>
          </div>
        </form>
      )}
    </section>
  );
}

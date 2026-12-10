import { ArrowRight } from 'lucide-react';
import { HERO_IMAGE_URL } from '../lib/classroomStore';
import { ResilientImage } from './MediaFrame';

interface PortalPageProps {
  onNavigate: (path: string) => void;
}

export function PortalPage({ onNavigate }: PortalPageProps) {
  return (
    <main className="max-w-[1280px] mx-auto px-5 sm:px-8 pb-24">
      <section className="pt-10 sm:pt-16 pb-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between py-1">
            <div className="space-y-5">
              <p className="text-xs font-medium text-[#52525B] tracking-wide">
                ICC Media Class · Learning AI Video
              </p>
              <h1 className="font-display text-[clamp(2.25rem,4.2vw,3.6rem)] font-semibold leading-[1.08] tracking-tight text-[#111113] max-w-xl">
                Screening and studio uploads for AI video class
              </h1>
              <p className="text-[15px] sm:text-base text-[#52525B] leading-[1.68] max-w-lg">
                Choose your dedicated workspace below. Lecturers create projects and screen student
                submissions fullscreen at <span className="font-mono text-[#111113]">/classupload/lecturer</span>.
                Students upload images, videos, MP3 or PDF files and leave feedback at{' '}
                <span className="font-mono text-[#111113]">/classupload/student</span>.
              </p>
            </div>

            <div className="mt-10 pt-6 border-t border-[#E4E4E7] grid grid-cols-1 sm:grid-cols-2 gap-4">
              <a
                href="/classupload/lecturer"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/lecturer');
                }}
                className="group p-5 rounded-xl bg-white border border-[#E4E4E7] hover:border-[#111113] transition-colors flex flex-col justify-between gap-4"
              >
                <div className="space-y-1">
                  <p className="font-mono text-xs text-[#71717A]">/classupload/lecturer</p>
                  <h2 className="font-display text-lg font-semibold text-[#111113]">
                    Lecturer Site
                  </h2>
                  <p className="text-xs text-[#52525B] leading-relaxed">
                    Create projects, share student URLs, and watch works fullscreen.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#111113] group-hover:text-[#1D4ED8] transition-colors">
                  Open Lecturer Site
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </a>

              <a
                href="/classupload/student"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/student');
                }}
                className="group p-5 rounded-xl bg-[#111113] text-white border border-[#111113] hover:bg-[#1D4ED8] hover:border-[#1D4ED8] transition-colors flex flex-col justify-between gap-4"
              >
                <div className="space-y-1">
                  <p className="font-mono text-xs text-white/65">/classupload/student</p>
                  <h2 className="font-display text-lg font-semibold text-white">
                    Student Site
                  </h2>
                  <p className="text-xs text-white/75 leading-relaxed">
                    Upload images, videos, MP3 or PDF files and post comments &amp; replies with Google.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-white">
                  Open Student Site
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </a>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative aspect-[16/10] lg:aspect-auto lg:h-full min-h-[300px] rounded-2xl overflow-hidden bg-[#111114] border border-[#E4E4E7]">
              <ResilientImage
                src={HERO_IMAGE_URL}
                alt="ICC Media Class screening room"
                title="ICC Media Class — Learning AI Video"
                dark
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/75 via-black/30 to-transparent pointer-events-none" />
              <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 text-white">
                <p className="text-[11px] text-white/75">Learning AI Video</p>
                <p className="font-display text-sm sm:text-base font-medium tracking-wide mt-0.5">
                  Direct project links via /classupload/student/[projectname]
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

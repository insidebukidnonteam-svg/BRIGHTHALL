import { Camera, Lock, Mic, MicOff, Video, VideoOff, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ClassSession, ParticipantRole, PreJoinSettings } from '../types/classroom';
import { getInitials, getProfileForRole, PROFILE_PRESETS } from '../utils/classroom';
import { readAndResizeAvatarFile } from '../utils/imageUpload';

interface PreJoinModalProps {
  session: ClassSession;
  defaultName?: string;
  defaultAvatarUrl?: string;
  defaultRole?: ParticipantRole;
  gradeOptions?: string[];
  handledOptions?: string[];
  canSwitchProfiles?: boolean;
  canTeach?: boolean;
  onRequestOwnerUnlock?: () => void;
  onCancel: () => void;
  onEnterClass: (settings: PreJoinSettings, stream: MediaStream | null) => void;
}

export function PreJoinModal({
  session,
  defaultName = PROFILE_PRESETS.Student.name,
  defaultAvatarUrl,
  defaultRole = 'Student',
  gradeOptions: propGradeOptions,
  handledOptions: propHandledOptions,
  canSwitchProfiles = false,
  canTeach = false,
  onRequestOwnerUnlock,
  onCancel,
  onEnterClass,
}: PreJoinModalProps) {
  const [displayName, setDisplayName] = useState(defaultName);
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(defaultAvatarUrl);
  const [role, setRole] = useState<ParticipantRole>(canTeach ? defaultRole : 'Student');
  const [gradeOptions, setGradeOptions] = useState<string[]>(
    propGradeOptions && propGradeOptions.length > 0
      ? propGradeOptions
      : ['Grade 9', 'Grade 10', 'Grade 11', 'Grade 12', 'College Year 1', 'College Year 2']
  );
  const [handledOptions, setHandledOptions] = useState<string[]>(
    propHandledOptions && propHandledOptions.length > 0
      ? propHandledOptions
      : ['Mathematics', 'Computer Science', 'Science', 'Business', 'UI/UX Design', 'General Studies']
  );
  const [grade, setGrade] = useState(gradeOptions[0] ?? 'Grade 10');
  const [currentHandled, setCurrentHandled] = useState(handledOptions[0] ?? 'Mathematics');
  const [isCameraOn, setIsCameraOn] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [error, setError] = useState('');
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);

  useEffect(() => {
    if (propGradeOptions && propGradeOptions.length > 0) {
      setGradeOptions(propGradeOptions);
      setGrade((prev) => (propGradeOptions.includes(prev) ? prev : propGradeOptions[0]));
    }
  }, [propGradeOptions]);

  useEffect(() => {
    if (propHandledOptions && propHandledOptions.length > 0) {
      setHandledOptions(propHandledOptions);
      setCurrentHandled((prev) => (propHandledOptions.includes(prev) ? prev : propHandledOptions[0]));
    }
  }, [propHandledOptions]);

  useEffect(() => {
    if (propGradeOptions && propHandledOptions) return;
    fetch('/api/options')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { grades?: string[]; handled?: string[] } | null) => {
        if (!propGradeOptions && data?.grades && Array.isArray(data.grades) && data.grades.length > 0) {
          setGradeOptions(data.grades);
          setGrade((prev) => (data.grades!.includes(prev) ? prev : data.grades![0]));
        }
        if (!propHandledOptions && data?.handled && Array.isArray(data.handled) && data.handled.length > 0) {
          setHandledOptions(data.handled);
          setCurrentHandled((prev) => (data.handled!.includes(prev) ? prev : data.handled![0]));
        }
      })
      .catch(() => {});
  }, [propGradeOptions, propHandledOptions]);

  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    setDisplayName(defaultName);
  }, [defaultName]);

  useEffect(() => {
    setRole(canTeach ? defaultRole : 'Student');
  }, [canTeach, defaultRole]);

  useEffect(() => {
    let active = true;
    let streamRef: MediaStream | null = null;

    async function initPreview() {
      if (!navigator.mediaDevices?.getUserMedia) {
        if (active) {
          setMediaNotice('Camera preview ready in avatar mode');
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef = stream;
        setLocalStream(stream);
        setMediaNotice(null);
      } catch {
        if (active) {
          setMediaNotice('Camera unavailable — using crisp studio avatar');
        }
      }
    }

    initPreview();

    return () => {
      active = false;
      if (streamRef) {
        // Only stop tracks if user cancels without entering; handled on cancel/enter
      }
    };
  }, []);

  useEffect(() => {
    if (videoRef.current && localStream && isCameraOn) {
      videoRef.current.srcObject = localStream;
    }
  }, [localStream, isCameraOn]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleCancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const handleCancel = () => {
    if (localStream) {
      localStream.getTracks().forEach((t) => t.stop());
    }
    onCancel();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = displayName.trim();
    if (trimmed.length < 2) {
      setError('Please enter your name (at least 2 characters).');
      return;
    }
    setError('');

    if (localStream) {
      localStream.getVideoTracks().forEach((t) => {
        t.enabled = isCameraOn;
      });
      localStream.getAudioTracks().forEach((t) => {
        t.enabled = !isMuted;
      });
    }

    onEnterClass(
      {
        displayName: trimmed,
        role: canTeach ? role : 'Student',
        grade,
        currentHandled,
        avatarUrl,
        isCameraOn,
        isMuted,
      },
      localStream
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="prejoin-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#061138]/80 p-4 backdrop-blur-md"
    >
      <div className="yellow-card relative w-full max-w-3xl overflow-hidden rounded-3xl p-6 sm:p-8">
        <button
          type="button"
          onClick={handleCancel}
          aria-label="Close pre-join screen"
          className="absolute top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#0B0F1A] bg-white text-[#0B0F1A] hover:bg-slate-100 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-6 pr-10">
          <p className="text-xs font-bold uppercase tracking-wider text-[#173BA8]">
            Ready to Join · {session.code}
          </p>
          <h2 id="prejoin-title" className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[#0B0F1A] sm:text-3xl">
            {session.title}
          </h2>
          <p className="mt-1 text-sm font-medium text-[#1E293B]">
            {session.instructor} · {session.scheduleLabel} · {session.durationMinutes} min
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-12 md:items-center">
          {/* Video Preview Frame */}
          <div className="md:col-span-7">
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border-2 border-[#0B0F1A] bg-[#0B1C54] shadow-inner">
              {localStream && isCameraOn ? (
                <video
                  ref={videoRef}
                  autoPlay
                  muted
                  playsInline
                  className="h-full w-full object-cover scale-x-[-1]"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-4 text-center">
                  <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-2 border-[#0B0F1A] bg-[#FFD426] font-display text-2xl font-extrabold text-[#0B0F1A]">
                    {avatarUrl ? (
                      <img src={avatarUrl} alt={displayName} className="h-full w-full object-cover" />
                    ) : (
                      getInitials(displayName)
                    )}
                  </div>
                  <p className="text-sm font-semibold text-blue-100">
                    {isCameraOn ? mediaNotice ?? 'Camera preview ready' : 'Camera is turned off'}
                  </p>
                </div>
              )}

              {/* Preview Toggles */}
              <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setIsMuted((prev) => !prev)}
                  aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                  className={`inline-flex items-center gap-2 rounded-full border-2 border-[#0B0F1A] px-4 py-2 text-xs font-bold cursor-pointer transition-colors ${
                    isMuted ? 'bg-[#EF4444] text-white' : 'bg-white text-[#0B0F1A] hover:bg-blue-50'
                  }`}
                >
                  {isMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  {isMuted ? 'Mic Muted' : 'Mic On'}
                </button>

                <button
                  type="button"
                  onClick={() => setIsCameraOn((prev) => !prev)}
                  aria-label={isCameraOn ? 'Turn off camera' : 'Turn on camera'}
                  className={`inline-flex items-center gap-2 rounded-full border-2 border-[#0B0F1A] px-4 py-2 text-xs font-bold cursor-pointer transition-colors ${
                    !isCameraOn ? 'bg-[#EF4444] text-white' : 'bg-white text-[#0B0F1A] hover:bg-blue-50'
                  }`}
                >
                  {isCameraOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
                  {isCameraOn ? 'Camera On' : 'Camera Off'}
                </button>
              </div>
            </div>
          </div>

          {/* Join Form */}
          <form onSubmit={handleSubmit} className="flex flex-col gap-4 md:col-span-5">
            <div>
              <label htmlFor="prejoin-name" className="block text-sm font-bold text-[#0B0F1A]">
                Your Display Name
              </label>
              <input
                id="prejoin-name"
                type="text"
                value={displayName}
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Enter your full name"
                className="mt-1.5 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-4 py-2.5 text-sm font-semibold text-[#0B0F1A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
              {error && (
                <p role="alert" className="mt-1.5 text-xs font-bold text-red-700">
                  {error}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 rounded-2xl border-2 border-[#0B0F1A] bg-white px-3.5 py-2">
              <span className="text-xs font-bold text-[#0B0F1A]">Profile Picture</span>
              <label
                htmlFor="prejoin-avatar-upload"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#0B0F1A] bg-[#FFD426] px-3 py-1 text-[11px] font-extrabold text-[#0B0F1A] hover:bg-[#ffe055] cursor-pointer"
              >
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                {avatarUrl ? 'Change Photo' : 'Add Photo'}
              </label>
              <input
                id="prejoin-avatar-upload"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    const resized = await readAndResizeAvatarFile(file);
                    setAvatarUrl(resized);
                    setError('');
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Invalid photo.');
                  }
                }}
                className="sr-only"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="prejoin-grade" className="block text-xs font-bold text-[#0B0F1A]">
                  Grade / Level
                </label>
                <select
                  id="prejoin-grade"
                  value={grade}
                  onChange={(e) => setGrade(e.target.value)}
                  className="mt-1.5 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-3 py-2 text-xs font-semibold text-[#0B0F1A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                >
                  {gradeOptions.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="prejoin-handled" className="block text-xs font-bold text-[#0B0F1A]">
                  Current Handled
                </label>
                <select
                  id="prejoin-handled"
                  value={currentHandled}
                  onChange={(e) => setCurrentHandled(e.target.value)}
                  className="mt-1.5 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-3 py-2 text-xs font-semibold text-[#0B0F1A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                >
                  {handledOptions.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <span className="block text-sm font-bold text-[#0B0F1A]">Join As</span>
              {canSwitchProfiles ? (
                <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {(['Student', 'Instructor'] as ParticipantRole[]).map((option) => {
                    const preset = PROFILE_PRESETS[option];
                    return (
                      <button
                        key={option}
                        type="button"
                        data-testid={
                          option === 'Instructor' ? 'prejoin-role-teacher' : 'prejoin-role-student'
                        }
                        onClick={() => {
                          setRole(option);
                          setDisplayName(getProfileForRole(option).name);
                          if (error) setError('');
                        }}
                        className={`rounded-full border-2 border-[#0B0F1A] px-3 py-2 text-xs font-extrabold cursor-pointer transition-colors ${
                          role === option
                            ? 'bg-[#1D4ED8] text-white'
                            : 'bg-white text-[#0B0F1A] hover:bg-blue-50'
                        }`}
                      >
                        {preset.name} · {preset.label}
                      </button>
                    );
                  })}
                </div>
              ) : canTeach ? (
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  {(['Student', 'Instructor'] as ParticipantRole[]).map((option) => (
                    <button
                      key={option}
                      type="button"
                      data-testid={
                        option === 'Instructor' ? 'prejoin-role-teacher' : 'prejoin-role-student'
                      }
                      onClick={() => setRole(option)}
                      className={`rounded-full border-2 border-[#0B0F1A] px-3 py-2 text-xs font-extrabold cursor-pointer transition-colors ${
                        role === option
                          ? 'bg-[#1D4ED8] text-white'
                          : 'bg-white text-[#0B0F1A] hover:bg-blue-50'
                      }`}
                    >
                      {option === 'Instructor' ? 'Teacher' : 'Student'}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="mt-1.5 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2 rounded-2xl border-2 border-[#0B0F1A] bg-white px-3.5 py-2 text-xs font-bold text-[#0B0F1A]">
                    <span>Joining as Student</span>
                    <button
                      type="button"
                      data-testid="prejoin-unlock-owner"
                      onClick={onRequestOwnerUnlock}
                      className="inline-flex items-center gap-1 rounded-full border border-[#0B0F1A] bg-[#FFD426] px-2.5 py-1 text-[11px] font-extrabold text-[#0B0F1A] hover:bg-[#ffe055] cursor-pointer"
                    >
                      <Lock className="h-3 w-3" aria-hidden="true" />
                      Owner / Teacher Sign-In
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-2 flex flex-col gap-2.5">
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] px-6 py-3 text-sm font-extrabold text-white shadow-md transition-transform hover:-translate-y-0.5 hover:bg-[#1E40AF] cursor-pointer"
              >
                Enter Classroom
              </button>
              <button
                type="button"
                onClick={handleCancel}
                className="inline-flex w-full items-center justify-center rounded-full border-2 border-[#0B0F1A] bg-white px-6 py-2.5 text-sm font-bold text-[#0B0F1A] hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

import { Camera, Trash2, User, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { validateProfileInput } from '../utils/classroom';
import { readAndResizeAvatarFile } from '../utils/imageUpload';
import { ProfileAvatar } from './ProfileAvatar';

interface ProfileSetupModalProps {
  initialName: string;
  initialAvatarUrl?: string;
  initialGrade?: string;
  initialHandled?: string;
  gradeOptions?: string[];
  handledOptions?: string[];
  onSave: (profile: {
    name: string;
    avatarUrl?: string;
    clearAvatar?: boolean;
    grade: string;
    currentHandled: string;
  }) => Promise<void> | void;
  onClose: () => void;
}

export function ProfileSetupModal({
  initialName,
  initialAvatarUrl,
  initialGrade = 'Grade 10',
  initialHandled = 'General Studies',
  gradeOptions: propGradeOptions,
  handledOptions: propHandledOptions,
  onSave,
  onClose,
}: ProfileSetupModalProps) {
  const [name, setName] = useState(initialName);
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(initialAvatarUrl);
  const [clearAvatar, setClearAvatar] = useState(false);
  const [grade, setGrade] = useState(initialGrade);
  const [currentHandled, setCurrentHandled] = useState(initialHandled);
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (propGradeOptions && propGradeOptions.length > 0) {
      setGradeOptions(propGradeOptions);
    }
  }, [propGradeOptions]);

  useEffect(() => {
    if (propHandledOptions && propHandledOptions.length > 0) {
      setHandledOptions(propHandledOptions);
    }
  }, [propHandledOptions]);

  useEffect(() => {
    if (propGradeOptions && propHandledOptions) return;
    fetch('/api/options')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { grades?: string[]; handled?: string[] } | null) => {
        if (!propGradeOptions && data?.grades && data.grades.length > 0) {
          setGradeOptions(data.grades);
        }
        if (!propHandledOptions && data?.handled && data.handled.length > 0) {
          setHandledOptions(data.handled);
        }
      })
      .catch(() => {});
  }, [propGradeOptions, propHandledOptions]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const resized = await readAndResizeAvatarFile(file);
      setAvatarUrl(resized);
      setClearAvatar(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load profile picture.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateProfileInput({ name, grade, currentHandled });
    if (!check.valid) {
      setError(check.error ?? 'Please enter a valid name.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSave({
        name: check.trimmedName,
        avatarUrl,
        clearAvatar,
        grade,
        currentHandled,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-setup-title"
      data-testid="profile-setup-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#061138]/85 p-4 backdrop-blur-md"
    >
      <div className="yellow-card relative w-full max-w-md rounded-3xl p-6 sm:p-8 text-[#0B0F1A]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close profile editor"
          className="absolute top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#0B0F1A] bg-white text-[#0B0F1A] hover:bg-slate-100 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="pr-10">
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#173BA8]">
            <User className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Your BrightHall Profile</span>
          </div>
          <h2
            id="profile-setup-title"
            className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[#0B0F1A]"
          >
            Set Your Name &amp; Photo
          </h2>
          <p className="mt-1 text-sm font-medium text-[#1E293B]">
            Your name and profile picture appear in Messages, Calls, and Live Classrooms so others can find and reach you.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {/* Profile Picture Uploader */}
          <div className="flex items-center gap-4 rounded-2xl border-2 border-[#0B0F1A] bg-white p-3.5">
            <ProfileAvatar name={name || 'User'} avatarUrl={avatarUrl} size="lg" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-[#0B0F1A]">Profile Picture</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <label
                  htmlFor="profile-avatar-upload"
                  className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] px-3 py-1.5 text-xs font-extrabold text-white hover:bg-[#1E40AF] cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  {avatarUrl ? 'Change Photo' : 'Upload Photo'}
                </label>
                <input
                  id="profile-avatar-upload"
                  data-testid="profile-avatar-input"
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleFileChange}
                  className="sr-only"
                />
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setAvatarUrl(undefined);
                      setClearAvatar(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-[#0B0F1A] bg-slate-100 px-2.5 py-1 text-xs font-bold text-[#0B0F1A] hover:bg-red-50 hover:text-red-700 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="profile-display-name" className="block text-xs font-bold text-[#0B0F1A]">
              Your Full Name
            </label>
            <input
              id="profile-display-name"
              data-testid="profile-name-input"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
              placeholder="Enter your name (e.g. Camille Reyes)"
              className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-4 py-2.5 text-sm font-semibold text-[#0B0F1A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="profile-grade" className="block text-xs font-bold text-[#0B0F1A]">
                Grade / Level
              </label>
              <select
                id="profile-grade"
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
                className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-3 py-2 text-xs font-semibold text-[#0B0F1A]"
              >
                {gradeOptions.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
                {!gradeOptions.includes(grade) && <option value={grade}>{grade}</option>}
              </select>
            </div>

            <div>
              <label htmlFor="profile-handled" className="block text-xs font-bold text-[#0B0F1A]">
                Subject / Focus
              </label>
              <select
                id="profile-handled"
                value={currentHandled}
                onChange={(e) => setCurrentHandled(e.target.value)}
                className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-3 py-2 text-xs font-semibold text-[#0B0F1A]"
              >
                {handledOptions.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
                {!handledOptions.includes(currentHandled) && (
                  <option value={currentHandled}>{currentHandled}</option>
                )}
              </select>
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-extrabold text-red-700">
              {error}
            </p>
          )}

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="submit"
              disabled={busy}
              data-testid="profile-save-btn"
              className="inline-flex w-full items-center justify-center rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] px-6 py-3 text-sm font-extrabold text-white hover:bg-[#1E40AF] cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Saving Profile...' : 'Save Profile'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex w-full items-center justify-center rounded-full border-2 border-[#0B0F1A] bg-white px-6 py-2 text-xs font-bold text-[#0B0F1A] hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

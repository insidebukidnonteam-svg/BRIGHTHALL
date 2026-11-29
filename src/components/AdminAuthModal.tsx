import { Camera, KeyRound, Lock, ShieldCheck, UserCheck, Users, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AdminAuthStatus } from '../types/classroom';
import { PROFILE_PRESETS, validateAdminPasscode } from '../utils/classroom';
import { readAndResizeAvatarFile } from '../utils/imageUpload';
import { ProfileAvatar } from './ProfileAvatar';

export type AuthModalTab = 'owner' | 'account' | 'register';

interface AdminAuthModalProps {
  status: AdminAuthStatus | null;
  initialTab?: AuthModalTab;
  gradeOptions?: string[];
  handledOptions?: string[];
  loading: boolean;
  error: string;
  onSubmitSetup: (adminName: string, passcode: string) => Promise<void>;
  onSubmitLogin: (passcode: string) => Promise<void>;
  onSubmitAccountLogin: (username: string, passcode: string) => Promise<void>;
  onSubmitAccountRegister?: (params: {
    name: string;
    username: string;
    role: 'student' | 'teacher';
    grade: string;
    currentHandled: string;
    avatarUrl?: string;
    passcode: string;
  }) => Promise<void>;
  onClose: () => void;
}

export function AdminAuthModal({
  status,
  initialTab = 'owner',
  gradeOptions: propGradeOptions,
  handledOptions: propHandledOptions,
  loading,
  error,
  onSubmitSetup,
  onSubmitLogin,
  onSubmitAccountLogin,
  onSubmitAccountRegister,
  onClose,
}: AdminAuthModalProps) {
  const isBootstrap = Boolean(status?.bootstrapRequired);
  const [tab, setTab] = useState<AuthModalTab>(isBootstrap ? 'owner' : initialTab);
  const [adminName, setAdminName] = useState(
    status?.adminName || PROFILE_PRESETS.Instructor.name
  );
  const [username, setUsername] = useState('');
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [localError, setLocalError] = useState('');

  // Register state
  const [regName, setRegName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regRole, setRegRole] = useState<'student' | 'teacher'>('student');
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
  const [regGrade, setRegGrade] = useState(gradeOptions[0] ?? 'Grade 10');
  const [regCurrentHandled, setRegCurrentHandled] = useState(handledOptions[0] ?? 'Mathematics');
  const [regAvatarUrl, setRegAvatarUrl] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (propGradeOptions && propGradeOptions.length > 0) {
      setGradeOptions(propGradeOptions);
      setRegGrade((prev) => (propGradeOptions.includes(prev) ? prev : propGradeOptions[0]));
    }
  }, [propGradeOptions]);

  useEffect(() => {
    if (propHandledOptions && propHandledOptions.length > 0) {
      setHandledOptions(propHandledOptions);
      setRegCurrentHandled((prev) => (propHandledOptions.includes(prev) ? prev : propHandledOptions[0]));
    }
  }, [propHandledOptions]);

  useEffect(() => {
    if (propGradeOptions && propHandledOptions) return;
    fetch('/api/options')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { grades?: string[]; handled?: string[] } | null) => {
        if (!propGradeOptions && data?.grades && Array.isArray(data.grades) && data.grades.length > 0) {
          setGradeOptions(data.grades);
          setRegGrade((prev) => (data.grades!.includes(prev) ? prev : data.grades![0]));
        }
        if (!propHandledOptions && data?.handled && Array.isArray(data.handled) && data.handled.length > 0) {
          setHandledOptions(data.handled);
          setRegCurrentHandled((prev) => (data.handled!.includes(prev) ? prev : data.handled![0]));
        }
      })
      .catch(() => {});
  }, [propGradeOptions, propHandledOptions]);

  useEffect(() => {
    if (isBootstrap) {
      setTab('owner');
    } else {
      setTab(initialTab);
    }
  }, [initialTab, isBootstrap]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (tab === 'owner' && isBootstrap) {
      if (adminName.trim().length < 2) {
        setLocalError('Authorized admin name must be at least 2 characters.');
        return;
      }
      const check = validateAdminPasscode(passcode, confirmPasscode);
      if (!check.valid) {
        setLocalError(check.error ?? 'Invalid admin passcode.');
        return;
      }
      setLocalError('');
      await onSubmitSetup(adminName.trim(), passcode.trim());
      return;
    }

    if (tab === 'owner') {
      if (!passcode.trim()) {
        setLocalError('Enter the owner admin passcode.');
        return;
      }
      setLocalError('');
      await onSubmitLogin(passcode.trim());
      return;
    }

    if (tab === 'register') {
      if (regName.trim().length < 2) {
        setLocalError('Display name must be at least 2 characters.');
        return;
      }
      const cleanUser = regUsername.trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,32}$/.test(cleanUser)) {
        setLocalError('Username must be 3-32 characters (letters, numbers, ., _, -).');
        return;
      }
      if (passcode.trim().length < 8) {
        setLocalError('Passcode must be at least 8 characters.');
        return;
      }
      if (confirmPasscode && passcode.trim() !== confirmPasscode.trim()) {
        setLocalError('Passcodes do not match.');
        return;
      }
      setLocalError('');
      if (onSubmitAccountRegister) {
        await onSubmitAccountRegister({
          name: regName.trim(),
          username: cleanUser,
          role: regRole,
          grade: regGrade,
          currentHandled: regCurrentHandled,
          avatarUrl: regAvatarUrl,
          passcode: passcode.trim(),
        });
      }
      return;
    }

    if (!username.trim() || !passcode.trim()) {
      setLocalError('Enter both username and passcode.');
      return;
    }
    setLocalError('');
    await onSubmitAccountLogin(username.trim().toLowerCase(), passcode.trim());
  };

  const displayError = localError || error;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-auth-title"
      data-testid="admin-auth-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#061138]/85 p-4 backdrop-blur-md"
    >
      <div className="yellow-card relative w-full max-w-md rounded-3xl p-6 sm:p-8 text-[#0B0F1A]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign-in modal"
          className="absolute top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#0B0F1A] bg-white text-[#0B0F1A] hover:bg-slate-100 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="pr-10">
          <div className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-white px-3 py-1 text-xs font-extrabold text-[#173BA8]">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {isBootstrap && tab === 'owner'
                ? 'First-Run Owner Setup'
                : tab === 'owner'
                ? 'Owner & Admin Only'
                : tab === 'register'
                ? 'Create New Account'
                : 'Student / Teacher Sign-In'}
            </span>
          </div>

          <h2
            id="admin-auth-title"
            className="mt-3 font-display text-2xl font-extrabold tracking-tight text-[#0B0F1A]"
          >
            {isBootstrap && tab === 'owner'
              ? 'Claim Owner Access'
              : tab === 'owner'
              ? 'Owner & Admin Sign-In'
              : tab === 'register'
              ? 'Create Your Account'
              : 'Account Sign-In'}
          </h2>
          <p className="mt-1 text-sm font-medium text-[#1E293B]">
            {isBootstrap && tab === 'owner'
              ? 'Set your private owner passcode to lock profile switching, account creation, and admin controls.'
              : tab === 'owner'
              ? 'Only the authorized owner can switch between Teacher and Student profiles and access full admin controls.'
              : tab === 'register'
              ? 'Enter your display name, grade level, and subject handled before joining classes.'
              : 'Sign in with your student or teacher account.'}
          </p>
        </div>

        {!isBootstrap && (
          <div
            role="tablist"
            aria-label="Sign-in method"
            className="mt-4 grid grid-cols-3 gap-1 rounded-full border-2 border-[#0B0F1A] bg-white p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'register'}
              data-testid="auth-tab-register"
              onClick={() => {
                setTab('register');
                setLocalError('');
              }}
              className={`inline-flex items-center justify-center gap-1 rounded-full px-2 py-1.5 text-[11px] sm:text-xs font-extrabold cursor-pointer transition-colors ${
                tab === 'register' ? 'bg-[#1D4ED8] text-white' : 'text-[#0B0F1A] hover:bg-blue-50'
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Register
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'account'}
              data-testid="auth-tab-account"
              onClick={() => {
                setTab('account');
                setLocalError('');
              }}
              className={`inline-flex items-center justify-center gap-1 rounded-full px-2 py-1.5 text-[11px] sm:text-xs font-extrabold cursor-pointer transition-colors ${
                tab === 'account' ? 'bg-[#1D4ED8] text-white' : 'text-[#0B0F1A] hover:bg-blue-50'
              }`}
            >
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'owner'}
              data-testid="auth-tab-owner"
              onClick={() => {
                setTab('owner');
                setLocalError('');
              }}
              className={`inline-flex items-center justify-center gap-1 rounded-full px-2 py-1.5 text-[11px] sm:text-xs font-extrabold cursor-pointer transition-colors ${
                tab === 'owner' ? 'bg-[#1D4ED8] text-white' : 'text-[#0B0F1A] hover:bg-blue-50'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              Owner
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          {tab === 'owner' && isBootstrap && (
            <div>
              <label htmlFor="admin-setup-name" className="block text-xs font-bold text-[#0B0F1A]">
                Owner Admin Name
              </label>
              <input
                id="admin-setup-name"
                type="text"
                value={adminName}
                onChange={(e) => {
                  setAdminName(e.target.value);
                  if (localError) setLocalError('');
                }}
                placeholder="e.g. Lead Instructor"
                className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-4 py-2.5 text-sm font-bold text-[#0B0F1A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
          )}

          {tab === 'register' && (
            <>
              <div className="flex items-center gap-3 rounded-2xl border-2 border-[#0B0F1A] bg-white p-2.5">
                <ProfileAvatar name={regName || 'New User'} avatarUrl={regAvatarUrl} size="md" />
                <div className="flex flex-1 items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0B0F1A]">Profile Picture</span>
                  <label
                    htmlFor="reg-avatar-upload"
                    className="inline-flex items-center gap-1 rounded-full border border-[#0B0F1A] bg-[#FFD426] px-3 py-1 text-[11px] font-extrabold text-[#0B0F1A] hover:bg-[#ffe055] cursor-pointer"
                  >
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    {regAvatarUrl ? 'Change' : 'Add Photo'}
                  </label>
                  <input
                    id="reg-avatar-upload"
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        const resized = await readAndResizeAvatarFile(file);
                        setRegAvatarUrl(resized);
                        setLocalError('');
                      } catch (err) {
                        setLocalError(err instanceof Error ? err.message : 'Invalid photo.');
                      }
                    }}
                    className="sr-only"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="reg-name" className="block text-xs font-bold text-[#0B0F1A]">
                  Display Name / Full Name
                </label>
                <input
                  id="reg-name"
                  type="text"
                  value={regName}
                  onChange={(e) => {
                    setRegName(e.target.value);
                    if (localError) setLocalError('');
                  }}
                  placeholder="e.g. Alex Rivera"
                  className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-3.5 py-2 text-xs font-semibold text-[#0B0F1A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                />
              </div>

              <div>
                <label htmlFor="reg-username" className="block text-xs font-bold text-[#0B0F1A]">
                  Username
                </label>
                <input
                  id="reg-username"
                  type="text"
                  value={regUsername}
                  onChange={(e) => {
                    setRegUsername(e.target.value);
                    if (localError) setLocalError('');
                  }}
                  placeholder="e.g. alex.rivera"
                  className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-3.5 py-2 text-xs font-semibold text-[#0B0F1A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="reg-grade" className="block text-xs font-bold text-[#0B0F1A]">
                    Grade / Level
                  </label>
                  <select
                    id="reg-grade"
                    value={regGrade}
                    onChange={(e) => setRegGrade(e.target.value)}
                    className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-3 py-2 text-xs font-semibold text-[#0B0F1A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                  >
                    {gradeOptions.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="reg-handled" className="block text-xs font-bold text-[#0B0F1A]">
                    Current Handled
                  </label>
                  <select
                    id="reg-handled"
                    value={regCurrentHandled}
                    onChange={(e) => setRegCurrentHandled(e.target.value)}
                    className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-3 py-2 text-xs font-semibold text-[#0B0F1A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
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
                <span className="block text-xs font-bold text-[#0B0F1A]">I am a</span>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRegRole('student')}
                    className={`rounded-full border-2 border-[#0B0F1A] py-1.5 text-xs font-extrabold cursor-pointer transition-colors ${
                      regRole === 'student' ? 'bg-[#1D4ED8] text-white' : 'bg-white text-[#0B0F1A]'
                    }`}
                  >
                    Student
                  </button>
                  <button
                    type="button"
                    onClick={() => setRegRole('teacher')}
                    className={`rounded-full border-2 border-[#0B0F1A] py-1.5 text-xs font-extrabold cursor-pointer transition-colors ${
                      regRole === 'teacher' ? 'bg-[#1D4ED8] text-white' : 'bg-white text-[#0B0F1A]'
                    }`}
                  >
                    Teacher
                  </button>
                </div>
              </div>
            </>
          )}

          {tab === 'account' && !isBootstrap && (
            <div>
              <label htmlFor="account-login-username" className="block text-xs font-bold text-[#0B0F1A]">
                Username
              </label>
              <input
                id="account-login-username"
                data-testid="account-login-username"
                type="text"
                autoFocus
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (localError) setLocalError('');
                }}
                placeholder="e.g. maria.santos"
                className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-4 py-2 text-xs font-bold text-[#0B0F1A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-passcode"
              className="block text-xs font-bold text-[#0B0F1A]"
            >
              {tab === 'owner' && isBootstrap
                ? 'Create Owner Passcode (min 8 chars)'
                : tab === 'owner'
                ? 'Owner Admin Passcode'
                : tab === 'register'
                ? 'Create Passcode (min 8 chars)'
                : 'Account Passcode'}
            </label>
            <input
              id="auth-passcode"
              type="password"
              autoFocus={tab === 'owner'}
              value={passcode}
              onChange={(e) => {
                setPasscode(e.target.value);
                if (localError) setLocalError('');
              }}
              placeholder={
                tab === 'owner' && isBootstrap || tab === 'register'
                  ? 'Enter at least 8 characters'
                  : 'Enter passcode'
              }
              className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-4 py-2 text-xs font-bold text-[#0B0F1A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
            />
          </div>

          {(isBootstrap && tab === 'owner' || tab === 'register') && (
            <div>
              <label htmlFor="auth-setup-confirm" className="block text-xs font-bold text-[#0B0F1A]">
                Confirm Passcode
              </label>
              <input
                id="auth-setup-confirm"
                type="password"
                value={confirmPasscode}
                onChange={(e) => {
                  setConfirmPasscode(e.target.value);
                  if (localError) setLocalError('');
                }}
                placeholder="Re-enter passcode"
                className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-4 py-2 text-xs font-bold text-[#0B0F1A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
          )}

          {displayError && (
            <p role="alert" data-testid="admin-auth-error" className="text-xs font-extrabold text-red-700">
              {displayError}
            </p>
          )}

          <div className="flex flex-col gap-2 pt-2">
            <button
              type="submit"
              disabled={loading}
              data-testid="auth-submit-btn"
              className="inline-flex w-full items-center justify-center gap-2 rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] px-6 py-2.5 text-xs sm:text-sm font-extrabold text-white hover:bg-[#1E40AF] cursor-pointer disabled:opacity-60"
            >
              {tab === 'owner' && isBootstrap || tab === 'register' ? (
                <UserCheck className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              )}
              {loading
                ? 'Processing...'
                : tab === 'owner' && isBootstrap
                ? 'Claim & Unlock Admin Dashboard'
                : tab === 'owner'
                ? 'Unlock Owner & Admin Access'
                : tab === 'register'
                ? 'Create Account & Enter'
                : 'Sign In to Account'}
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

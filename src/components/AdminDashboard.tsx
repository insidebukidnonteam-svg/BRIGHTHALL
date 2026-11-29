import {
  ArrowLeft,
  ArrowRight,
  CalendarPlus,
  Camera,
  Check,
  Edit3,
  FileText,
  Lock,
  Megaphone,
  Paperclip,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  AccountRole,
  Announcement,
  AnnouncementFormInput,
  AnnouncementPriority,
  ClassSession,
  ClassStatus,
  ClassSubject,
  ManagedUser,
  ManagedUserFormInput,
  ParticipantRole,
} from '../types/classroom';
import {
  addRegistrationOption,
  generateMeetingCode,
  PROFILE_PRESETS,
  removeRegistrationOption,
  renameRegistrationOption,
  validateAnnouncementForm,
  validateManagedUserForm,
  validateScheduleForm,
} from '../utils/classroom';
import { readAndResizeAvatarFile } from '../utils/imageUpload';
import { ProfileAvatar } from './ProfileAvatar';

interface AdminDashboardProps {
  classes: ClassSession[];
  announcements: Announcement[];
  users: ManagedUser[];
  userName: string;
  userRole: ParticipantRole;
  adminName: string;
  canSwitchProfiles: boolean;
  onChangeUserName: (name: string) => void;
  onSwitchRole: (role: ParticipantRole) => void;
  onLogoutAdmin: () => Promise<void> | void;
  onCreateAnnouncement: (input: AnnouncementFormInput) => Promise<void>;
  onUpdateAnnouncement: (
    id: string,
    input: AnnouncementFormInput & { removeAttachment?: boolean }
  ) => Promise<void>;
  onDeleteAnnouncement: (id: string) => Promise<void>;
  onDeleteAllAnnouncements: () => Promise<void>;
  onCreateClass: (session: ClassSession) => Promise<void>;
  onUpdateClass: (id: string, patch: Partial<ClassSession>) => Promise<void>;
  onDeleteClass: (id: string) => Promise<void>;
  onDeleteAllClasses: () => Promise<void>;
  onCreateUser: (input: ManagedUserFormInput) => Promise<void>;
  onUpdateUser: (
    id: string,
    patch: {
      name?: string;
      role?: AccountRole;
      grade?: string;
      currentHandled?: string;
      avatarUrl?: string;
      passcode?: string;
    }
  ) => Promise<void>;
  onDeleteUser: (id: string) => Promise<void>;
  onDeleteAllUsers: () => Promise<void>;
  gradeOptions: string[];
  handledOptions: string[];
  onSaveGradeOptions: (grades: string[]) => Promise<string[]>;
  onSaveHandledOptions: (handled: string[]) => Promise<string[]>;
  onJoinClassAsRole: (session: ClassSession, role: ParticipantRole) => void;
  onBackToLobby: () => void;
}

const SUBJECT_OPTIONS: Exclude<ClassSubject, 'All'>[] = [
  'Design',
  'Computer Science',
  'Mathematics',
  'Business',
];

const ACCOUNT_ROLE_OPTIONS: { value: AccountRole; label: string }[] = [
  { value: 'student', label: 'Student' },
  { value: 'teacher', label: 'Teacher' },
  { value: 'admin', label: 'Admin' },
];

export function AdminDashboard({
  classes,
  announcements,
  users,
  userName,
  userRole,
  adminName,
  canSwitchProfiles,
  onChangeUserName,
  onSwitchRole,
  onLogoutAdmin,
  onCreateAnnouncement,
  onUpdateAnnouncement,
  onDeleteAnnouncement,
  onDeleteAllAnnouncements,
  onCreateClass,
  onUpdateClass,
  onDeleteClass,
  onDeleteAllClasses,
  onCreateUser,
  onUpdateUser,
  onDeleteUser,
  onDeleteAllUsers,
  gradeOptions,
  handledOptions,
  onSaveGradeOptions,
  onSaveHandledOptions,
  onJoinClassAsRole,
  onBackToLobby,
}: AdminDashboardProps) {
  // Announcement form state (create or edit)
  const [editingAnnId, setEditingAnnId] = useState<string | null>(null);
  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');
  const [annAuthor, setAnnAuthor] = useState(userName || PROFILE_PRESETS.Instructor.name);
  const [annPriority, setAnnPriority] = useState<AnnouncementPriority>('Normal');
  const [annAttachmentName, setAnnAttachmentName] = useState<string | undefined>(undefined);
  const [annAttachmentDataUrl, setAnnAttachmentDataUrl] = useState<string | undefined>(undefined);
  const [annRemoveAttachment, setAnnRemoveAttachment] = useState(false);
  const [annErrors, setAnnErrors] = useState<Partial<Record<keyof AnnouncementFormInput, string>>>(
    {}
  );
  const [annFileError, setAnnFileError] = useState('');
  const [annBusy, setAnnBusy] = useState(false);
  const [confirmClearAnns, setConfirmClearAnns] = useState(false);

  // Class form state (create or edit)
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [clsTitle, setClsTitle] = useState('');
  const [clsInstructor, setClsInstructor] = useState(userName || 'Prof. Elena Vance');
  const [clsSubject, setClsSubject] = useState<Exclude<ClassSubject, 'All'>>('Design');
  const [clsScheduleLabel, setClsScheduleLabel] = useState('Live Now');
  const [clsDuration, setClsDuration] = useState(60);
  const [clsStatus, setClsStatus] = useState<ClassStatus>('live');
  const [clsDescription, setClsDescription] = useState('');
  const [clsErrors, setClsErrors] = useState<Record<string, string>>({});
  const [clsBusy, setClsBusy] = useState(false);
  const [confirmClearClasses, setConfirmClearClasses] = useState(false);

  // Managed User Account form state (Students, Teachers, & Admins)
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [usrName, setUsrName] = useState('');
  const [usrUsername, setUsrUsername] = useState('');
  const [usrRole, setUsrRole] = useState<AccountRole>('student');
  const [usrGrade, setUsrGrade] = useState(gradeOptions[0] ?? 'Grade 10');
  const [usrCurrentHandled, setUsrCurrentHandled] = useState(handledOptions[0] ?? 'Mathematics');
  const [newGradeInput, setNewGradeInput] = useState('');
  const [newHandledInput, setNewHandledInput] = useState('');
  const [editingGrade, setEditingGrade] = useState<string | null>(null);
  const [editingGradeValue, setEditingGradeValue] = useState('');
  const [editingHandled, setEditingHandled] = useState<string | null>(null);
  const [editingHandledValue, setEditingHandledValue] = useState('');
  const [optionsBusy, setOptionsBusy] = useState(false);
  const [optionsError, setOptionsError] = useState('');
  const [usrPasscode, setUsrPasscode] = useState('');
  const [usrAvatarUrl, setUsrAvatarUrl] = useState<string | undefined>(undefined);
  const [usrErrors, setUsrErrors] = useState<Record<string, string>>({});
  const [usrBusy, setUsrBusy] = useState(false);
  const [usrFilter, setUsrFilter] = useState<'all' | AccountRole>('all');
  const [confirmClearUsers, setConfirmClearUsers] = useState(false);

  useEffect(() => {
    if (!editingUserId && gradeOptions.length > 0 && !gradeOptions.includes(usrGrade)) {
      setUsrGrade(gradeOptions[0]);
    }
  }, [gradeOptions, editingUserId, usrGrade]);

  useEffect(() => {
    if (!editingUserId && handledOptions.length > 0 && !handledOptions.includes(usrCurrentHandled)) {
      setUsrCurrentHandled(handledOptions[0]);
    }
  }, [handledOptions, editingUserId, usrCurrentHandled]);

  const visibleUsers = useMemo(
    () => (usrFilter === 'all' ? users : users.filter((u) => u.role === usrFilter)),
    [users, usrFilter]
  );

  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const flashFeedback = (msg: string) => {
    setStatusFeedback(msg);
    window.setTimeout(() => {
      setStatusFeedback((curr) => (curr === msg ? null : curr));
    }, 3000);
  };

  const resetAnnouncementForm = () => {
    setEditingAnnId(null);
    setAnnTitle('');
    setAnnMessage('');
    setAnnAuthor(userName || PROFILE_PRESETS.Instructor.name);
    setAnnPriority('Normal');
    setAnnAttachmentName(undefined);
    setAnnAttachmentDataUrl(undefined);
    setAnnRemoveAttachment(false);
    setAnnErrors({});
    setAnnFileError('');
  };

  const startEditAnnouncement = (ann: Announcement) => {
    setEditingAnnId(ann.id);
    setAnnTitle(ann.title);
    setAnnMessage(ann.message);
    setAnnAuthor(ann.author);
    setAnnPriority(ann.priority);
    setAnnAttachmentName(ann.attachmentName);
    setAnnAttachmentDataUrl(ann.attachmentDataUrl);
    setAnnRemoveAttachment(false);
    setAnnErrors({});
    setAnnFileError('');
  };

  const handleAnnouncementFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setAnnFileError('Attachment must be under 2 MB.');
      return;
    }
    setAnnFileError('');
    setAnnRemoveAttachment(false);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAnnAttachmentName(file.name);
        setAnnAttachmentDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload: AnnouncementFormInput = {
      title: annTitle,
      message: annMessage,
      author: annAuthor,
      priority: annPriority,
      attachmentName: annAttachmentName,
      attachmentDataUrl: annAttachmentDataUrl,
    };
    const check = validateAnnouncementForm(payload);
    if (!check.valid) {
      setAnnErrors(check.errors);
      return;
    }
    setAnnErrors({});
    setAnnBusy(true);
    try {
      if (editingAnnId) {
        await onUpdateAnnouncement(editingAnnId, {
          ...payload,
          removeAttachment: annRemoveAttachment,
        });
        flashFeedback('Announcement updated.');
      } else {
        await onCreateAnnouncement(payload);
        flashFeedback('Announcement uploaded and published.');
      }
      resetAnnouncementForm();
    } catch (err) {
      flashFeedback(err instanceof Error ? err.message : 'Unable to save announcement.');
    } finally {
      setAnnBusy(false);
    }
  };

  const resetClassForm = () => {
    setEditingClassId(null);
    setClsTitle('');
    setClsInstructor(userName || PROFILE_PRESETS.Instructor.name);
    setClsSubject('Design');
    setClsScheduleLabel('Live Now');
    setClsDuration(60);
    setClsStatus('live');
    setClsDescription('');
    setClsErrors({});
  };

  const startEditClass = (cls: ClassSession) => {
    setEditingClassId(cls.id);
    setClsTitle(cls.title);
    setClsInstructor(cls.instructor);
    setClsSubject(cls.subject);
    setClsScheduleLabel(cls.scheduleLabel);
    setClsDuration(cls.durationMinutes);
    setClsStatus(cls.status);
    setClsDescription(cls.description);
    setClsErrors({});
  };

  const handleSubmitClass = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateScheduleForm({
      title: clsTitle,
      instructor: clsInstructor,
      subject: clsSubject,
      scheduleLabel: clsScheduleLabel,
      durationMinutes: Number(clsDuration),
      description: clsDescription,
    });
    if (!check.valid) {
      setClsErrors(check.errors as Record<string, string>);
      return;
    }
    setClsErrors({});
    setClsBusy(true);
    try {
      if (editingClassId) {
        await onUpdateClass(editingClassId, {
          title: clsTitle.trim(),
          instructor: clsInstructor.trim(),
          subject: clsSubject,
          scheduleLabel: clsScheduleLabel.trim(),
          durationMinutes: Number(clsDuration),
          status: clsStatus,
          description: clsDescription.trim(),
        });
        flashFeedback('Class session updated.');
      } else {
        const prefix =
          clsSubject === 'Design'
            ? 'DES'
            : clsSubject === 'Computer Science'
            ? 'CSC'
            : clsSubject === 'Mathematics'
            ? 'MTH'
            : 'BUS';
        await onCreateClass({
          id: `class-${Date.now()}`,
          code: generateMeetingCode(prefix),
          title: clsTitle.trim(),
          instructor: clsInstructor.trim(),
          subject: clsSubject,
          scheduleLabel: clsScheduleLabel.trim(),
          durationMinutes: Number(clsDuration),
          enrolledCount: 1,
          status: clsStatus,
          description: clsDescription.trim(),
        });
        flashFeedback('New class created.');
      }
      resetClassForm();
    } catch (err) {
      flashFeedback(err instanceof Error ? err.message : 'Unable to save class.');
    } finally {
      setClsBusy(false);
    }
  };

  const handleAddGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = addRegistrationOption(gradeOptions, newGradeInput);
    if (!check.valid) {
      setOptionsError(check.error ?? 'Unable to add grade option.');
      return;
    }
    setOptionsError('');
    setOptionsBusy(true);
    try {
      await onSaveGradeOptions(check.options);
      setNewGradeInput('');
      flashFeedback('Grade level added.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save grade level.';
      setOptionsError(msg);
      flashFeedback(msg);
    } finally {
      setOptionsBusy(false);
    }
  };

  const handleStartEditGrade = (value: string) => {
    setEditingGrade(value);
    setEditingGradeValue(value);
    setOptionsError('');
  };

  const handleSaveEditGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGrade) return;
    if (editingGradeValue.trim() === editingGrade) {
      setEditingGrade(null);
      setEditingGradeValue('');
      setOptionsError('');
      return;
    }
    const check = renameRegistrationOption(gradeOptions, editingGrade, editingGradeValue);
    if (!check.valid) {
      setOptionsError(check.error ?? 'Unable to rename grade option.');
      return;
    }
    setOptionsError('');
    setOptionsBusy(true);
    try {
      await onSaveGradeOptions(check.options);
      if (usrGrade === editingGrade && check.renamedTo) {
        setUsrGrade(check.renamedTo);
      }
      setEditingGrade(null);
      setEditingGradeValue('');
      flashFeedback('Grade level updated.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update grade level.';
      setOptionsError(msg);
      flashFeedback(msg);
    } finally {
      setOptionsBusy(false);
    }
  };

  const handleRemoveGrade = async (gradeToRemove: string) => {
    const check = removeRegistrationOption(gradeOptions, gradeToRemove);
    if (!check.valid) {
      setOptionsError(check.error ?? 'Unable to remove grade option.');
      return;
    }
    setOptionsError('');
    setOptionsBusy(true);
    try {
      await onSaveGradeOptions(check.options);
      if (editingGrade === gradeToRemove) {
        setEditingGrade(null);
        setEditingGradeValue('');
      }
      flashFeedback('Grade level removed.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to remove grade level.';
      setOptionsError(msg);
      flashFeedback(msg);
    } finally {
      setOptionsBusy(false);
    }
  };

  const handleAddHandled = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = addRegistrationOption(handledOptions, newHandledInput);
    if (!check.valid) {
      setOptionsError(check.error ?? 'Unable to add subject option.');
      return;
    }
    setOptionsError('');
    setOptionsBusy(true);
    try {
      await onSaveHandledOptions(check.options);
      setNewHandledInput('');
      flashFeedback('Subject handled added.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save subject handled.';
      setOptionsError(msg);
      flashFeedback(msg);
    } finally {
      setOptionsBusy(false);
    }
  };

  const handleStartEditHandled = (value: string) => {
    setEditingHandled(value);
    setEditingHandledValue(value);
    setOptionsError('');
  };

  const handleSaveEditHandled = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingHandled) return;
    if (editingHandledValue.trim() === editingHandled) {
      setEditingHandled(null);
      setEditingHandledValue('');
      setOptionsError('');
      return;
    }
    const check = renameRegistrationOption(handledOptions, editingHandled, editingHandledValue);
    if (!check.valid) {
      setOptionsError(check.error ?? 'Unable to rename subject option.');
      return;
    }
    setOptionsError('');
    setOptionsBusy(true);
    try {
      await onSaveHandledOptions(check.options);
      if (usrCurrentHandled === editingHandled && check.renamedTo) {
        setUsrCurrentHandled(check.renamedTo);
      }
      setEditingHandled(null);
      setEditingHandledValue('');
      flashFeedback('Subject handled updated.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update subject handled.';
      setOptionsError(msg);
      flashFeedback(msg);
    } finally {
      setOptionsBusy(false);
    }
  };

  const handleRemoveHandled = async (handledToRemove: string) => {
    const check = removeRegistrationOption(handledOptions, handledToRemove);
    if (!check.valid) {
      setOptionsError(check.error ?? 'Unable to remove subject option.');
      return;
    }
    setOptionsError('');
    setOptionsBusy(true);
    try {
      await onSaveHandledOptions(check.options);
      if (editingHandled === handledToRemove) {
        setEditingHandled(null);
        setEditingHandledValue('');
      }
      flashFeedback('Subject handled removed.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to remove subject handled.';
      setOptionsError(msg);
      flashFeedback(msg);
    } finally {
      setOptionsBusy(false);
    }
  };

  const resetUserForm = () => {
    setEditingUserId(null);
    setUsrName('');
    setUsrUsername('');
    setUsrRole('student');
    if (gradeOptions.length > 0) setUsrGrade(gradeOptions[0]);
    if (handledOptions.length > 0) setUsrCurrentHandled(handledOptions[0]);
    setUsrPasscode('');
    setUsrAvatarUrl(undefined);
    setUsrErrors({});
  };

  const startEditUser = (u: ManagedUser) => {
    setEditingUserId(u.id);
    setUsrName(u.name);
    setUsrUsername(u.username);
    setUsrRole(u.role);
    if (u.grade) setUsrGrade(u.grade);
    if (u.currentHandled) setUsrCurrentHandled(u.currentHandled);
    setUsrAvatarUrl(u.avatarUrl);
    setUsrPasscode('');
    setUsrErrors({});
  };

  const handleSubmitUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateManagedUserForm({
      name: usrName,
      username: usrUsername,
      role: usrRole,
      passcode: usrPasscode,
      isEdit: Boolean(editingUserId),
    });
    if (!check.valid) {
      setUsrErrors(check.errors);
      return;
    }
    setUsrErrors({});
    setUsrBusy(true);
    try {
      if (editingUserId) {
        await onUpdateUser(editingUserId, {
          name: usrName.trim(),
          role: usrRole,
          grade: usrGrade,
          currentHandled: usrCurrentHandled,
          avatarUrl: usrAvatarUrl ?? '',
          ...(usrPasscode.trim() ? { passcode: usrPasscode.trim() } : {}),
        });
        flashFeedback('Account updated.');
      } else {
        await onCreateUser({
          name: usrName.trim(),
          username: check.normalizedUsername,
          role: usrRole,
          grade: usrGrade,
          currentHandled: usrCurrentHandled,
          avatarUrl: usrAvatarUrl,
          passcode: usrPasscode.trim(),
        });
        flashFeedback('Account created.');
      }
      resetUserForm();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save account.';
      setUsrErrors({ username: msg });
      flashFeedback(msg);
    } finally {
      setUsrBusy(false);
    }
  };

  return (
    <div data-testid="admin-dashboard" className="royal-gradient-canvas min-h-screen text-white">
      {/* Top Admin Header */}
      <header className="sticky top-0 z-40 border-b border-white/15 bg-[#0E246E]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onBackToLobby}
              className="inline-flex items-center gap-2 rounded-full border-2 border-[#0B0F1A] bg-white px-4 py-2 text-xs font-extrabold text-[#0B0F1A] hover:bg-blue-50 cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to Classes
            </button>
            <div className="min-w-0">
              <p className="font-display text-lg font-extrabold tracking-tight text-white">
                BrightHall Admin Control Center
              </p>
              <p className="text-xs font-medium text-blue-200">
                Authorized: <span className="font-bold text-[#FFD426]">{adminName}</span> · Full
                control over announcements, classes, and active profile
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {canSwitchProfiles ? (
              <div className="flex flex-wrap items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-[#0B1C54] p-1">
                <span className="pl-3 text-xs font-bold text-blue-200">Profile:</span>
                <button
                  type="button"
                  data-testid="admin-role-teacher"
                  onClick={() => onSwitchRole('Instructor')}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-extrabold cursor-pointer transition-colors ${
                    userRole === 'Instructor'
                      ? 'bg-[#FFD426] text-[#0B0F1A]'
                      : 'text-white hover:bg-white/10'
                  }`}
                >
                  {PROFILE_PRESETS.Instructor.name} · {PROFILE_PRESETS.Instructor.label}
                </button>
                <button
                  type="button"
                  data-testid="admin-role-student"
                  onClick={() => onSwitchRole('Student')}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-extrabold cursor-pointer transition-colors ${
                    userRole === 'Student'
                      ? 'bg-[#FFD426] text-[#0B0F1A]'
                      : 'text-white hover:bg-white/10'
                  }`}
                >
                  {PROFILE_PRESETS.Student.name} · {PROFILE_PRESETS.Student.label}
                </button>
              </div>
            ) : (
              <span
                data-testid="admin-owner-switch-locked"
                className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-[#0B1C54] px-3.5 py-1.5 text-xs font-extrabold text-[#FFD426]"
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Owner-Only Profile Switch
              </span>
            )}

            <button
              type="button"
              data-testid="admin-logout-button"
              onClick={onLogoutAdmin}
              className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-[#EF4444] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#DC2626] cursor-pointer whitespace-nowrap"
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Lock Admin
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-10 px-4 py-10 sm:px-6 lg:px-8">
        {statusFeedback && (
          <div
            role="status"
            data-testid="admin-status-toast"
            className="fixed right-5 bottom-5 z-50 yellow-card rounded-full px-5 py-2.5 text-center text-xs font-extrabold text-[#0B0F1A] shadow-xl"
          >
            {statusFeedback}
          </div>
        )}

        {/* Section 1: Owner Profile & Anytime Role Switching */}
        <section className="yellow-card rounded-3xl p-6 sm:p-7">
          <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <div className="max-w-xl">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#173BA8]">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>
                  {canSwitchProfiles
                    ? 'Owner-Verified Profile & Role Control'
                    : 'Authorized Admin Account'}
                </span>
              </div>
              <h1 className="mt-1 font-display text-2xl font-extrabold text-[#0B0F1A]">
                {canSwitchProfiles
                  ? 'Switch Between Teacher & Student Anytime'
                  : `Signed In as ${adminName}`}
              </h1>
              <p className="mt-1 text-sm font-medium text-[#1E293B]">
                {canSwitchProfiles
                  ? 'Only you (the verified owner) can switch anytime between Teacher and Student profiles before joining or live inside any room.'
                  : 'Switching between teacher and student profiles is restricted to the primary owner account.'}
              </p>
            </div>

            {canSwitchProfiles && (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div>
                  <label htmlFor="admin-display-name" className="block text-xs font-bold text-[#0B0F1A]">
                    My Display Name
                  </label>
                  <input
                    id="admin-display-name"
                    type="text"
                    value={userName}
                    onChange={(e) => onChangeUserName(e.target.value)}
                    placeholder="Enter your name"
                    className="mt-1 w-full sm:w-56 rounded-2xl border-2 border-[#0B0F1A] bg-white px-4 py-2.5 text-sm font-bold text-[#0B0F1A]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSwitchRole('Instructor')}
                    className={`inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] px-4 py-2.5 text-xs font-extrabold cursor-pointer transition-colors ${
                      userRole === 'Instructor'
                        ? 'bg-[#1D4ED8] text-white'
                        : 'bg-white text-[#0B0F1A] hover:bg-blue-50'
                    }`}
                  >
                    <UserCheck className="h-4 w-4" aria-hidden="true" />
                    Teacher Mode
                  </button>
                  <button
                    type="button"
                    onClick={() => onSwitchRole('Student')}
                    className={`inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] px-4 py-2.5 text-xs font-extrabold cursor-pointer transition-colors ${
                      userRole === 'Student'
                        ? 'bg-[#1D4ED8] text-white'
                        : 'bg-white text-[#0B0F1A] hover:bg-blue-50'
                    }`}
                  >
                    Student Mode
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Section 2: Announcements Upload, Edit, Delete, Remove All */}
        <section className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-extrabold text-white sm:text-3xl">
                Announcements Control
              </h2>
              <p className="mt-1 text-sm text-blue-100">
                Upload new class announcements with optional files, edit existing posts, or remove
                all announcements at once.
              </p>
            </div>

            {announcements.length > 0 && (
              <div className="flex items-center gap-2">
                {!confirmClearAnns ? (
                  <button
                    type="button"
                    data-testid="remove-all-announcements"
                    onClick={() => setConfirmClearAnns(true)}
                    className="inline-flex items-center gap-2 rounded-full border-2 border-[#0B0F1A] bg-[#EF4444] px-5 py-2.5 text-xs font-extrabold text-white hover:bg-[#DC2626] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Remove All Announcements
                  </button>
                ) : (
                  <div className="flex items-center gap-2 rounded-full border-2 border-[#0B0F1A] bg-white p-1">
                    <button
                      type="button"
                      data-testid="confirm-remove-all-announcements"
                      onClick={async () => {
                        await onDeleteAllAnnouncements();
                        setConfirmClearAnns(false);
                        flashFeedback('All announcements removed.');
                      }}
                      className="rounded-full bg-[#EF4444] px-4 py-1.5 text-xs font-extrabold text-white hover:bg-[#DC2626] cursor-pointer"
                    >
                      Confirm Remove All
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearAnns(false)}
                      className="rounded-full px-3 py-1.5 text-xs font-bold text-[#0B0F1A] hover:bg-slate-100 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Announcement Form Card */}
            <form
              onSubmit={handleSubmitAnnouncement}
              className="yellow-card rounded-3xl p-6 lg:col-span-5 space-y-4 self-start"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-extrabold text-[#0B0F1A]">
                  <Megaphone className="h-4 w-4 text-[#173BA8]" aria-hidden="true" />
                  <span>{editingAnnId ? 'Edit Announcement' : 'Upload Announcement'}</span>
                </div>
                {editingAnnId && (
                  <button
                    type="button"
                    onClick={resetAnnouncementForm}
                    className="rounded-full border border-[#0B0F1A] bg-white px-3 py-1 text-xs font-bold text-[#0B0F1A] cursor-pointer"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              <div>
                <label htmlFor="ann-title" className="block text-xs font-bold text-[#0B0F1A]">
                  Title
                </label>
                <input
                  id="ann-title"
                  type="text"
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder="e.g. Week 4 Studio Critique Moving to 3 PM"
                  className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#0B0F1A]"
                />
                {annErrors.title && (
                  <p className="mt-1 text-xs font-bold text-red-700">{annErrors.title}</p>
                )}
              </div>

              <div>
                <label htmlFor="ann-message" className="block text-xs font-bold text-[#0B0F1A]">
                  Announcement Message
                </label>
                <textarea
                  id="ann-message"
                  rows={3}
                  value={annMessage}
                  onChange={(e) => setAnnMessage(e.target.value)}
                  placeholder="Share schedule updates, exam notes, or class reminders..."
                  className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-3.5 py-2.5 text-sm font-medium text-[#0B0F1A]"
                />
                {annErrors.message && (
                  <p className="mt-1 text-xs font-bold text-red-700">{annErrors.message}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ann-author" className="block text-xs font-bold text-[#0B0F1A]">
                    Posted By
                  </label>
                  <input
                    id="ann-author"
                    type="text"
                    value={annAuthor}
                    onChange={(e) => setAnnAuthor(e.target.value)}
                    className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-3.5 py-2 text-sm font-semibold text-[#0B0F1A]"
                  />
                  {annErrors.author && (
                    <p className="mt-1 text-xs font-bold text-red-700">{annErrors.author}</p>
                  )}
                </div>

                <div>
                  <span className="block text-xs font-bold text-[#0B0F1A]">Priority</span>
                  <div className="mt-1 grid grid-cols-2 gap-1.5">
                    {(['Normal', 'Important'] as AnnouncementPriority[]).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setAnnPriority(p)}
                        className={`rounded-full border-2 border-[#0B0F1A] py-2 text-xs font-bold cursor-pointer ${
                          annPriority === p
                            ? 'bg-[#1D4ED8] text-white'
                            : 'bg-white text-[#0B0F1A]'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="ann-file-upload"
                  className="block text-xs font-bold text-[#0B0F1A]"
                >
                  Upload Image or Document (Optional)
                </label>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="ann-file-upload"
                    className="inline-flex items-center gap-2 rounded-full border-2 border-[#0B0F1A] bg-white px-4 py-2 text-xs font-bold text-[#0B0F1A] hover:bg-blue-50 cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    Choose File
                  </label>
                  <input
                    id="ann-file-upload"
                    type="file"
                    accept="image/*,.pdf,.txt,.doc,.docx"
                    onChange={handleAnnouncementFileChange}
                    className="sr-only"
                  />
                  {annAttachmentName && (
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-[#0B0F1A] bg-[#FFFDF2] px-3 py-1 text-xs font-bold text-[#0B0F1A]">
                      <Paperclip className="h-3.5 w-3.5" />
                      <span className="max-w-[140px] truncate">{annAttachmentName}</span>
                      <button
                        type="button"
                        aria-label="Remove attachment"
                        onClick={() => {
                          setAnnAttachmentName(undefined);
                          setAnnAttachmentDataUrl(undefined);
                          setAnnRemoveAttachment(true);
                        }}
                        className="ml-1 text-red-700 hover:text-red-900 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
                {annFileError && (
                  <p className="mt-1 text-xs font-bold text-red-700">{annFileError}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={annBusy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] px-6 py-3 text-sm font-extrabold text-white hover:bg-[#1E40AF] cursor-pointer disabled:opacity-60"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {editingAnnId ? 'Save Changes' : 'Publish Announcement'}
              </button>
            </form>

            {/* Announcements List */}
            <div className="lg:col-span-7 space-y-4">
              {announcements.length === 0 ? (
                <div className="yellow-card rounded-3xl p-8 text-center">
                  <p className="font-display text-lg font-extrabold text-[#0B0F1A]">
                    No announcements posted yet
                  </p>
                  <p className="mt-1 text-sm font-medium text-[#1E293B]">
                    Use the form on the left to upload an announcement with text or an attachment.
                  </p>
                </div>
              ) : (
                announcements.map((ann) => (
                  <article
                    key={ann.id}
                    data-testid={`admin-announcement-${ann.id}`}
                    className="yellow-card rounded-3xl p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-[#173BA8]">
                          {ann.priority} · {ann.author} · {ann.createdAt}
                          {ann.updatedAt ? ` · Edited ${ann.updatedAt}` : ''}
                        </p>
                        <h3 className="mt-1 font-display text-lg font-extrabold text-[#0B0F1A]">
                          {ann.title}
                        </h3>
                        <p className="mt-1.5 text-sm leading-relaxed text-[#1E293B]">
                          {ann.message}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditAnnouncement(ann)}
                          aria-label={`Edit ${ann.title}`}
                          className="inline-flex items-center gap-1 rounded-full border-2 border-[#0B0F1A] bg-white px-3.5 py-1.5 text-xs font-bold text-[#0B0F1A] hover:bg-blue-50 cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteAnnouncement(ann.id);
                            if (editingAnnId === ann.id) resetAnnouncementForm();
                            flashFeedback('Announcement deleted.');
                          }}
                          aria-label={`Delete ${ann.title}`}
                          className="inline-flex items-center gap-1 rounded-full border-2 border-[#0B0F1A] bg-[#EF4444] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#DC2626] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </div>
                    </div>

                    {ann.attachmentDataUrl && (
                      <div className="mt-4 overflow-hidden rounded-2xl border-2 border-[#0B0F1A] bg-white p-2">
                        {ann.attachmentDataUrl.startsWith('data:image/') ? (
                          <img
                            src={ann.attachmentDataUrl}
                            alt={ann.attachmentName ?? 'Announcement attachment'}
                            className="max-h-48 w-full rounded-xl object-cover"
                          />
                        ) : (
                          <a
                            href={ann.attachmentDataUrl}
                            download={ann.attachmentName ?? 'attachment'}
                            className="inline-flex items-center gap-2 px-2 py-1 text-xs font-bold text-[#1D4ED8] hover:underline"
                          >
                            <FileText className="h-4 w-4" />
                            {ann.attachmentName ?? 'Download attachment'}
                          </a>
                        )}
                      </div>
                    )}
                  </article>
                ))
              )}
            </div>
          </div>
        </section>

        {/* Section 3: Classes Full Control (Add, Edit, Delete, Remove All) */}
        <section className="space-y-6 border-t border-white/15 pt-10">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-extrabold text-white sm:text-3xl">
                Classes &amp; Rooms Control
              </h2>
              <p className="mt-1 text-sm text-blue-100">
                Add new classes, edit any title/instructor/schedule, jump in as Teacher or Student,
                or remove all classes.
              </p>
            </div>

            {classes.length > 0 && (
              <div className="flex items-center gap-2">
                {!confirmClearClasses ? (
                  <button
                    type="button"
                    data-testid="remove-all-classes"
                    onClick={() => setConfirmClearClasses(true)}
                    className="inline-flex items-center gap-2 rounded-full border-2 border-[#0B0F1A] bg-[#EF4444] px-5 py-2.5 text-xs font-extrabold text-white hover:bg-[#DC2626] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Remove All Classes
                  </button>
                ) : (
                  <div className="flex items-center gap-2 rounded-full border-2 border-[#0B0F1A] bg-white p-1">
                    <button
                      type="button"
                      data-testid="confirm-remove-all-classes"
                      onClick={async () => {
                        await onDeleteAllClasses();
                        setConfirmClearClasses(false);
                        flashFeedback('All classes removed.');
                      }}
                      className="rounded-full bg-[#EF4444] px-4 py-1.5 text-xs font-extrabold text-white hover:bg-[#DC2626] cursor-pointer"
                    >
                      Confirm Remove All
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearClasses(false)}
                      className="rounded-full px-3 py-1.5 text-xs font-bold text-[#0B0F1A] hover:bg-slate-100 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Add / Edit Class Form */}
            <form
              onSubmit={handleSubmitClass}
              className="yellow-card rounded-3xl p-6 lg:col-span-5 space-y-4 self-start"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-extrabold text-[#0B0F1A]">
                  <CalendarPlus className="h-4 w-4 text-[#173BA8]" aria-hidden="true" />
                  <span>{editingClassId ? 'Edit Class Session' : 'Add New Class'}</span>
                </div>
                {editingClassId && (
                  <button
                    type="button"
                    onClick={resetClassForm}
                    className="rounded-full border border-[#0B0F1A] bg-white px-3 py-1 text-xs font-bold text-[#0B0F1A] cursor-pointer"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              <div>
                <label htmlFor="admin-cls-title" className="block text-xs font-bold text-[#0B0F1A]">
                  Class Title
                </label>
                <input
                  id="admin-cls-title"
                  type="text"
                  value={clsTitle}
                  onChange={(e) => setClsTitle(e.target.value)}
                  placeholder="e.g. Interactive Web Architecture"
                  className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-3.5 py-2 text-sm font-semibold text-[#0B0F1A]"
                />
                {clsErrors.title && (
                  <p className="mt-1 text-xs font-bold text-red-700">{clsErrors.title}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="admin-cls-instructor"
                    className="block text-xs font-bold text-[#0B0F1A]"
                  >
                    Teacher / Host
                  </label>
                  <input
                    id="admin-cls-instructor"
                    type="text"
                    value={clsInstructor}
                    onChange={(e) => setClsInstructor(e.target.value)}
                    className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-3.5 py-2 text-sm font-semibold text-[#0B0F1A]"
                  />
                  {clsErrors.instructor && (
                    <p className="mt-1 text-xs font-bold text-red-700">{clsErrors.instructor}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="admin-cls-subject"
                    className="block text-xs font-bold text-[#0B0F1A]"
                  >
                    Subject
                  </label>
                  <select
                    id="admin-cls-subject"
                    value={clsSubject}
                    onChange={(e) =>
                      setClsSubject(e.target.value as Exclude<ClassSubject, 'All'>)
                    }
                    className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-3 py-2 text-sm font-semibold text-[#0B0F1A]"
                  >
                    {SUBJECT_OPTIONS.map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label
                    htmlFor="admin-cls-schedule"
                    className="block text-xs font-bold text-[#0B0F1A]"
                  >
                    Schedule
                  </label>
                  <input
                    id="admin-cls-schedule"
                    type="text"
                    value={clsScheduleLabel}
                    onChange={(e) => setClsScheduleLabel(e.target.value)}
                    className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-3 py-2 text-xs font-semibold text-[#0B0F1A]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="admin-cls-duration"
                    className="block text-xs font-bold text-[#0B0F1A]"
                  >
                    Minutes
                  </label>
                  <input
                    id="admin-cls-duration"
                    type="number"
                    min={15}
                    max={240}
                    value={clsDuration}
                    onChange={(e) => setClsDuration(Number(e.target.value))}
                    className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-3 py-2 text-xs font-semibold text-[#0B0F1A]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="admin-cls-status"
                    className="block text-xs font-bold text-[#0B0F1A]"
                  >
                    Status
                  </label>
                  <select
                    id="admin-cls-status"
                    value={clsStatus}
                    onChange={(e) => setClsStatus(e.target.value as ClassStatus)}
                    className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-3 py-2 text-xs font-semibold text-[#0B0F1A]"
                  >
                    <option value="live">Live Now</option>
                    <option value="upcoming">Upcoming</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="admin-cls-desc" className="block text-xs font-bold text-[#0B0F1A]">
                  Syllabus Description
                </label>
                <textarea
                  id="admin-cls-desc"
                  rows={2}
                  value={clsDescription}
                  onChange={(e) => setClsDescription(e.target.value)}
                  placeholder="Topics covered in this session..."
                  className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-3.5 py-2 text-sm font-medium text-[#0B0F1A]"
                />
                {clsErrors.description && (
                  <p className="mt-1 text-xs font-bold text-red-700">{clsErrors.description}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={clsBusy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] px-6 py-3 text-sm font-extrabold text-white hover:bg-[#1E40AF] cursor-pointer disabled:opacity-60"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {editingClassId ? 'Save Class Changes' : 'Add Class Session'}
              </button>
            </form>

            {/* Managed Classes List */}
            <div className="lg:col-span-7 space-y-4">
              {classes.length === 0 ? (
                <div className="yellow-card rounded-3xl p-8 text-center">
                  <p className="font-display text-lg font-extrabold text-[#0B0F1A]">
                    No classes scheduled
                  </p>
                  <p className="mt-1 text-sm font-medium text-[#1E293B]">
                    Add a new class using the form on the left.
                  </p>
                </div>
              ) : (
                classes.map((cls) => (
                  <article
                    key={cls.id}
                    data-testid={`admin-class-${cls.id}`}
                    className="yellow-card rounded-3xl p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-[#173BA8]">
                          {cls.subject} · {cls.scheduleLabel} ·{' '}
                          <span className="font-mono text-[#0B0F1A]">{cls.code}</span> ·{' '}
                          {cls.durationMinutes} min
                        </p>
                        <h3 className="mt-1 font-display text-lg font-extrabold text-[#0B0F1A]">
                          {cls.title}
                        </h3>
                        <p className="mt-1 text-xs font-bold text-[#1E293B]">
                          Instructor: {cls.instructor}
                        </p>
                        <p className="mt-1 text-sm text-[#1E293B]">{cls.description}</p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditClass(cls)}
                          aria-label={`Edit class ${cls.title}`}
                          className="inline-flex items-center gap-1 rounded-full border-2 border-[#0B0F1A] bg-white px-3.5 py-1.5 text-xs font-bold text-[#0B0F1A] hover:bg-blue-50 cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteClass(cls.id);
                            if (editingClassId === cls.id) resetClassForm();
                            flashFeedback('Class deleted.');
                          }}
                          aria-label={`Delete class ${cls.title}`}
                          className="inline-flex items-center gap-1 rounded-full border-2 border-[#0B0F1A] bg-[#EF4444] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#DC2626] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#0B0F1A]/15 pt-3">
                      <button
                        type="button"
                        onClick={() => onJoinClassAsRole(cls, 'Instructor')}
                        className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] px-4 py-1.5 text-xs font-extrabold text-white hover:bg-[#1E40AF] cursor-pointer"
                      >
                        Enter as Teacher
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onJoinClassAsRole(cls, 'Student')}
                        className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-white px-4 py-1.5 text-xs font-extrabold text-[#0B0F1A] hover:bg-blue-50 cursor-pointer"
                      >
                        Enter as Student
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>
        </section>

        {/* Section 4: Students, Teachers & Admins Account Management */}
        <section className="space-y-6 border-t border-white/15 pt-10" data-testid="admin-accounts-section">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-extrabold text-white sm:text-3xl">
                Students, Teachers &amp; Admins
              </h2>
              <p className="mt-1 text-sm text-blue-100">
                Create and manage Student, Teacher, and Admin login accounts with individual
                passcodes.
              </p>
            </div>

            {users.length > 0 && (
              <div className="flex items-center gap-2">
                {!confirmClearUsers ? (
                  <button
                    type="button"
                    data-testid="remove-all-users"
                    onClick={() => setConfirmClearUsers(true)}
                    className="inline-flex items-center gap-2 rounded-full border-2 border-[#0B0F1A] bg-[#EF4444] px-5 py-2.5 text-xs font-extrabold text-white hover:bg-[#DC2626] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Remove All Accounts
                  </button>
                ) : (
                  <div className="flex items-center gap-2 rounded-full border-2 border-[#0B0F1A] bg-white p-1">
                    <button
                      type="button"
                      data-testid="confirm-remove-all-users"
                      onClick={async () => {
                        await onDeleteAllUsers();
                        setConfirmClearUsers(false);
                        flashFeedback('All created accounts removed.');
                      }}
                      className="rounded-full bg-[#EF4444] px-4 py-1.5 text-xs font-extrabold text-white hover:bg-[#DC2626] cursor-pointer"
                    >
                      Confirm Remove All
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearUsers(false)}
                      className="rounded-full px-3 py-1.5 text-xs font-bold text-[#0B0F1A] hover:bg-slate-100 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid gap-6 lg:grid-cols-12 items-start">
            <div className="lg:col-span-5 space-y-6">
              {/* Create / Edit Account Form */}
              <form
                onSubmit={handleSubmitUser}
                className="yellow-card rounded-3xl p-6 space-y-4"
              >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-extrabold text-[#0B0F1A]">
                  <UserPlus className="h-4 w-4 text-[#173BA8]" aria-hidden="true" />
                  <span>{editingUserId ? 'Edit Account' : 'Create Account'}</span>
                </div>
                {editingUserId && (
                  <button
                    type="button"
                    onClick={resetUserForm}
                    className="rounded-full border border-[#0B0F1A] bg-white px-3 py-1 text-xs font-bold text-[#0B0F1A] cursor-pointer"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3 rounded-2xl border-2 border-[#0B0F1A] bg-white p-3">
                <ProfileAvatar name={usrName || 'User'} avatarUrl={usrAvatarUrl} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-[#0B0F1A]">Profile Picture (optional)</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <label
                      htmlFor="usr-avatar-upload"
                      className="inline-flex items-center gap-1 rounded-full border border-[#0B0F1A] bg-[#FFD426] px-2.5 py-1 text-[11px] font-extrabold text-[#0B0F1A] hover:bg-[#ffe055] cursor-pointer"
                    >
                      <Camera className="h-3 w-3" aria-hidden="true" />
                      {usrAvatarUrl ? 'Change Photo' : 'Upload Photo'}
                    </label>
                    <input
                      id="usr-avatar-upload"
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        try {
                          const resized = await readAndResizeAvatarFile(file);
                          setUsrAvatarUrl(resized);
                        } catch (err) {
                          flashFeedback(err instanceof Error ? err.message : 'Invalid photo.');
                        }
                      }}
                      className="sr-only"
                    />
                    {usrAvatarUrl && (
                      <button
                        type="button"
                        onClick={() => setUsrAvatarUrl(undefined)}
                        className="text-[11px] font-bold text-red-700 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="usr-name" className="block text-xs font-bold text-[#0B0F1A]">
                  Full Name
                </label>
                <input
                  id="usr-name"
                  data-testid="user-form-name"
                  type="text"
                  value={usrName}
                  onChange={(e) => setUsrName(e.target.value)}
                  placeholder="e.g. Maria Santos"
                  className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-3.5 py-2 text-sm font-semibold text-[#0B0F1A]"
                />
                {usrErrors.name && (
                  <p className="mt-1 text-xs font-bold text-red-700">{usrErrors.name}</p>
                )}
              </div>

              <div>
                <label htmlFor="usr-username" className="block text-xs font-bold text-[#0B0F1A]">
                  Username
                </label>
                <input
                  id="usr-username"
                  data-testid="user-form-username"
                  type="text"
                  disabled={Boolean(editingUserId)}
                  value={usrUsername}
                  onChange={(e) => setUsrUsername(e.target.value)}
                  placeholder="e.g. maria.santos"
                  className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-3.5 py-2 text-sm font-semibold text-[#0B0F1A] disabled:bg-slate-100"
                />
                {usrErrors.username && (
                  <p className="mt-1 text-xs font-bold text-red-700">{usrErrors.username}</p>
                )}
              </div>

              <div>
                <span className="block text-xs font-bold text-[#0B0F1A]">Account Role</span>
                <div className="mt-1 grid grid-cols-3 gap-1.5">
                  {ACCOUNT_ROLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      data-testid={`user-role-${opt.value}`}
                      onClick={() => setUsrRole(opt.value)}
                      className={`rounded-full border-2 border-[#0B0F1A] py-2 text-xs font-extrabold cursor-pointer transition-colors ${
                        usrRole === opt.value
                          ? 'bg-[#1D4ED8] text-white'
                          : 'bg-white text-[#0B0F1A] hover:bg-blue-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {usrErrors.role && (
                  <p className="mt-1 text-xs font-bold text-red-700">{usrErrors.role}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="usr-grade" className="block text-xs font-bold text-[#0B0F1A]">
                    Grade / Level
                  </label>
                  <select
                    id="usr-grade"
                    value={usrGrade}
                    onChange={(e) => setUsrGrade(e.target.value)}
                    className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-3 py-2 text-xs font-semibold text-[#0B0F1A]"
                  >
                    {gradeOptions.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                    {usrGrade && !gradeOptions.includes(usrGrade) && (
                      <option value={usrGrade}>{usrGrade}</option>
                    )}
                  </select>
                </div>

                <div>
                  <label htmlFor="usr-handled" className="block text-xs font-bold text-[#0B0F1A]">
                    Current Handled
                  </label>
                  <select
                    id="usr-handled"
                    value={usrCurrentHandled}
                    onChange={(e) => setUsrCurrentHandled(e.target.value)}
                    className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-3 py-2 text-xs font-semibold text-[#0B0F1A]"
                  >
                    {handledOptions.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                    {usrCurrentHandled && !handledOptions.includes(usrCurrentHandled) && (
                      <option value={usrCurrentHandled}>{usrCurrentHandled}</option>
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="usr-passcode" className="block text-xs font-bold text-[#0B0F1A]">
                  {editingUserId
                    ? 'New Passcode (optional, min 8 chars)'
                    : 'Login Passcode (min 8 chars)'}
                </label>
                <input
                  id="usr-passcode"
                  data-testid="user-form-passcode"
                  type="password"
                  value={usrPasscode}
                  onChange={(e) => setUsrPasscode(e.target.value)}
                  placeholder={editingUserId ? 'Leave blank to keep existing' : 'Enter at least 8 characters'}
                  className="mt-1 w-full rounded-2xl border-2 border-[#0B0F1A] bg-white px-3.5 py-2 text-sm font-semibold text-[#0B0F1A]"
                />
                {usrErrors.passcode && (
                  <p className="mt-1 text-xs font-bold text-red-700">{usrErrors.passcode}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={usrBusy}
                data-testid="user-form-submit"
                className="inline-flex w-full items-center justify-center gap-2 rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] px-6 py-3 text-sm font-extrabold text-white hover:bg-[#1E40AF] cursor-pointer disabled:opacity-60"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {editingUserId ? 'Save Account Changes' : 'Create Account'}
              </button>
            </form>

            <div
              data-testid="registration-options-console"
              className="yellow-card rounded-3xl p-6 space-y-5"
            >
              <div className="flex items-center gap-2 text-sm font-extrabold text-[#0B0F1A]">
                <Edit3 className="h-4 w-4 text-[#173BA8]" aria-hidden="true" />
                <span>Registration Options Console</span>
              </div>
              <p className="text-xs font-semibold text-slate-700">
                Add, rename, or remove Grade levels and Current Handled Subjects available in account forms and sign-up dropdowns.
              </p>

              {optionsError && (
                <p
                  role="alert"
                  data-testid="options-error"
                  className="rounded-2xl border-2 border-red-700 bg-red-50 px-3 py-2 text-xs font-extrabold text-red-700"
                >
                  {optionsError}
                </p>
              )}

              <div>
                <span className="block text-xs font-bold text-[#0B0F1A]">Grade Levels</span>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {gradeOptions.map((g) =>
                    editingGrade === g ? (
                      <form
                        key={g}
                        onSubmit={handleSaveEditGrade}
                        className="inline-flex items-center gap-1 rounded-full border-2 border-[#1D4ED8] bg-white px-2 py-0.5"
                      >
                        <input
                          type="text"
                          autoFocus
                          data-testid="options-edit-grade-input"
                          value={editingGradeValue}
                          onChange={(e) => {
                            setEditingGradeValue(e.target.value);
                            if (optionsError) setOptionsError('');
                          }}
                          aria-label={`Edit grade ${g}`}
                          className="w-28 bg-transparent px-1 py-0.5 text-xs font-bold text-[#0B0F1A] focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={optionsBusy}
                          data-testid="options-save-grade-btn"
                          aria-label="Save grade edit"
                          className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#1D4ED8] text-white hover:bg-blue-800 cursor-pointer disabled:opacity-50"
                        >
                          <Check className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingGrade(null);
                            setEditingGradeValue('');
                            setOptionsError('');
                          }}
                          aria-label="Cancel grade edit"
                          className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-100 text-[#0B0F1A] hover:bg-slate-200 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </form>
                    ) : (
                      <span
                        key={g}
                        data-testid={`options-grade-chip-${g}`}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#0B0F1A] bg-white px-2.5 py-1 text-xs font-bold text-[#0B0F1A]"
                      >
                        <span>{g}</span>
                        <button
                          type="button"
                          disabled={optionsBusy}
                          data-testid={`options-edit-grade-${g}`}
                          onClick={() => handleStartEditGrade(g)}
                          aria-label={`Change ${g}`}
                          title={`Change ${g}`}
                          className="text-[#173BA8] hover:text-[#1D4ED8] cursor-pointer disabled:opacity-40"
                        >
                          <Edit3 className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={optionsBusy || gradeOptions.length <= 1}
                          data-testid={`options-remove-grade-${g}`}
                          onClick={() => void handleRemoveGrade(g)}
                          aria-label={`Remove ${g}`}
                          title={
                            gradeOptions.length <= 1
                              ? 'At least one grade level is required'
                              : `Remove ${g}`
                          }
                          className="text-red-600 hover:text-red-800 cursor-pointer font-black disabled:opacity-35 disabled:cursor-not-allowed"
                        >
                          ×
                        </button>
                      </span>
                    )
                  )}
                </div>
                <form onSubmit={handleAddGrade} className="mt-2.5 flex items-center gap-2">
                  <input
                    type="text"
                    data-testid="options-add-grade-input"
                    value={newGradeInput}
                    onChange={(e) => {
                      setNewGradeInput(e.target.value);
                      if (optionsError) setOptionsError('');
                    }}
                    placeholder="Add grade (e.g. Grade 8, Senior)"
                    aria-label="Add new grade level"
                    className="flex-1 rounded-2xl border-2 border-[#0B0F1A] bg-white px-3 py-1.5 text-xs font-semibold text-[#0B0F1A]"
                  />
                  <button
                    type="submit"
                    disabled={optionsBusy}
                    data-testid="options-add-grade-btn"
                    className="rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-blue-700 cursor-pointer disabled:opacity-50"
                  >
                    Add
                  </button>
                </form>
              </div>

              <div>
                <span className="block text-xs font-bold text-[#0B0F1A]">Current Handled Subjects</span>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {handledOptions.map((h) =>
                    editingHandled === h ? (
                      <form
                        key={h}
                        onSubmit={handleSaveEditHandled}
                        className="inline-flex items-center gap-1 rounded-full border-2 border-[#1D4ED8] bg-white px-2 py-0.5"
                      >
                        <input
                          type="text"
                          autoFocus
                          data-testid="options-edit-handled-input"
                          value={editingHandledValue}
                          onChange={(e) => {
                            setEditingHandledValue(e.target.value);
                            if (optionsError) setOptionsError('');
                          }}
                          aria-label={`Edit subject ${h}`}
                          className="w-32 bg-transparent px-1 py-0.5 text-xs font-bold text-[#0B0F1A] focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={optionsBusy}
                          data-testid="options-save-handled-btn"
                          aria-label="Save subject edit"
                          className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#1D4ED8] text-white hover:bg-blue-800 cursor-pointer disabled:opacity-50"
                        >
                          <Check className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingHandled(null);
                            setEditingHandledValue('');
                            setOptionsError('');
                          }}
                          aria-label="Cancel subject edit"
                          className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-100 text-[#0B0F1A] hover:bg-slate-200 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </form>
                    ) : (
                      <span
                        key={h}
                        data-testid={`options-handled-chip-${h}`}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#0B0F1A] bg-white px-2.5 py-1 text-xs font-bold text-[#0B0F1A]"
                      >
                        <span>{h}</span>
                        <button
                          type="button"
                          disabled={optionsBusy}
                          data-testid={`options-edit-handled-${h}`}
                          onClick={() => handleStartEditHandled(h)}
                          aria-label={`Change ${h}`}
                          title={`Change ${h}`}
                          className="text-[#173BA8] hover:text-[#1D4ED8] cursor-pointer disabled:opacity-40"
                        >
                          <Edit3 className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={optionsBusy || handledOptions.length <= 1}
                          data-testid={`options-remove-handled-${h}`}
                          onClick={() => void handleRemoveHandled(h)}
                          aria-label={`Remove ${h}`}
                          title={
                            handledOptions.length <= 1
                              ? 'At least one subject option is required'
                              : `Remove ${h}`
                          }
                          className="text-red-600 hover:text-red-800 cursor-pointer font-black disabled:opacity-35 disabled:cursor-not-allowed"
                        >
                          ×
                        </button>
                      </span>
                    )
                  )}
                </div>
                <form onSubmit={handleAddHandled} className="mt-2.5 flex items-center gap-2">
                  <input
                    type="text"
                    data-testid="options-add-handled-input"
                    value={newHandledInput}
                    onChange={(e) => {
                      setNewHandledInput(e.target.value);
                      if (optionsError) setOptionsError('');
                    }}
                    placeholder="Add subject (e.g. Robotics, History)"
                    aria-label="Add new subject handled"
                    className="flex-1 rounded-2xl border-2 border-[#0B0F1A] bg-white px-3 py-1.5 text-xs font-semibold text-[#0B0F1A]"
                  />
                  <button
                    type="submit"
                    disabled={optionsBusy}
                    data-testid="options-add-handled-btn"
                    className="rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-blue-700 cursor-pointer disabled:opacity-50"
                  >
                    Add
                  </button>
                </form>
              </div>
            </div>
            </div>

            {/* Managed Users List */}
            <div className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {(['all', 'student', 'teacher', 'admin'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setUsrFilter(tab)}
                    className={`rounded-full border-2 px-4 py-1.5 text-xs font-extrabold capitalize cursor-pointer transition-colors ${
                      usrFilter === tab
                        ? 'border-[#0B0F1A] bg-[#FFD426] text-[#0B0F1A]'
                        : 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                    }`}
                  >
                    {tab === 'all' ? `All (${users.length})` : `${tab}s`}
                  </button>
                ))}
              </div>

              {visibleUsers.length === 0 ? (
                <div className="yellow-card rounded-3xl p-8 text-center">
                  <Users className="mx-auto h-7 w-7 text-[#173BA8]" aria-hidden="true" />
                  <p className="mt-2 font-display text-lg font-extrabold text-[#0B0F1A]">
                    No accounts in this view yet
                  </p>
                  <p className="mt-1 text-sm font-medium text-[#1E293B]">
                    Use the form on the left to add Students, Teachers, or Admins.
                  </p>
                </div>
              ) : (
                visibleUsers.map((usr) => (
                  <article
                    key={usr.id}
                    data-testid={`admin-user-${usr.username}`}
                    className="yellow-card rounded-3xl p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3.5">
                        <ProfileAvatar name={usr.name} avatarUrl={usr.avatarUrl} size="lg" />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full border border-[#0B0F1A] bg-white px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-[#173BA8]">
                              {usr.role}
                            </span>
                            <span className="font-mono text-xs font-bold text-[#1E293B]">
                              @{usr.username}
                            </span>
                          </div>
                          <h3 className="mt-1 font-display text-lg font-extrabold text-[#0B0F1A]">
                            {usr.name}
                          </h3>
                          <p className="mt-0.5 text-xs font-bold text-[#173BA8]">
                            {usr.grade || 'Grade 10'} · {usr.currentHandled || 'General Studies'}
                          </p>
                          <p className="text-xs font-medium text-[#1E293B]">
                            Created by {usr.createdBy} · {usr.createdAt}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditUser(usr)}
                          aria-label={`Edit account ${usr.name}`}
                          className="inline-flex items-center gap-1 rounded-full border-2 border-[#0B0F1A] bg-white px-3.5 py-1.5 text-xs font-bold text-[#0B0F1A] hover:bg-blue-50 cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteUser(usr.id);
                            if (editingUserId === usr.id) resetUserForm();
                            flashFeedback('Account deleted.');
                          }}
                          aria-label={`Delete account ${usr.name}`}
                          className="inline-flex items-center gap-1 rounded-full border-2 border-[#0B0F1A] bg-[#EF4444] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#DC2626] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </div>
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

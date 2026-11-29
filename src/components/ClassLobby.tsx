import {
  ArrowRight,
  BarChart3,
  CalendarPlus,
  Camera,
  Check,
  Copy,
  FileText,
  LayoutGrid,
  Lock,
  LogOut,
  Megaphone,
  MessageSquare,
  PenTool,
  Phone,
  Search,
  ShieldCheck,
  UserCheck,
  Video,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { HERO_STUDIO_IMAGE, INSTRUCTOR_STAGE_IMAGE } from '../data/seedClasses';
import type {
  Announcement,
  ClassSession,
  ClassSubject,
  ParticipantRole,
  UserContact,
} from '../types/classroom';
import {
  filterClasses,
  filterContactsForMessaging,
  formatMeetingCode,
  PROFILE_PRESETS,
  validateMeetingCode,
} from '../utils/classroom';
import { Navbar } from './Navbar';
import { ProfileAvatar } from './ProfileAvatar';

interface ClassLobbyProps {
  classes: ClassSession[];
  announcements: Announcement[];
  userName: string;
  userRole: ParticipantRole;
  userAvatarUrl?: string;
  contacts: UserContact[];
  contactsLoading?: boolean;
  canSwitchProfiles?: boolean;
  canAccessAdmin?: boolean;
  adminAuthenticated?: boolean;
  onSwitchRole: (role: ParticipantRole) => void;
  onSelectClass: (session: ClassSession) => void;
  onJoinByCode: (code: string) => void;
  onOpenSchedule: () => void;
  onStartInstantClass: () => void;
  onOpenAdmin: () => void;
  onOpenAccountLogin: () => void;
  onOpenEditProfile: () => void;
  onOpenMessagesWithContact: (contactName?: string) => void;
  onStartDirectCall: (contact: UserContact, type: 'audio' | 'video') => void;
  onLogout: () => void;
}

const SUBJECT_TABS: ClassSubject[] = ['All', 'Design', 'Computer Science', 'Mathematics', 'Business'];

const CLASSROOM_TOOLS = [
  {
    number: '01',
    title: 'Interactive Whiteboard',
    description:
      'Sketch diagrams, annotate formulas, and export clean PNG snapshots together during any lecture.',
    icon: PenTool,
  },
  {
    number: '02',
    title: 'Instant Class Polls',
    description:
      'Check student comprehension in seconds with live voting bars and one-click poll creation.',
    icon: BarChart3,
  },
  {
    number: '03',
    title: 'Spotlight & Gallery Modes',
    description:
      'Switch seamlessly between full-class seminar grids and focused instructor spotlight views.',
    icon: LayoutGrid,
  },
  {
    number: '04',
    title: 'Moderated Class Chat',
    description:
      'Keep questions organized beside the stage with raised-hand priority and instant hand-lowering.',
    icon: MessageSquare,
  },
];

export function ClassLobby({
  classes,
  announcements,
  userName,
  userRole,
  userAvatarUrl,
  contacts,
  contactsLoading = false,
  canSwitchProfiles = false,
  canAccessAdmin = false,
  adminAuthenticated = false,
  onSwitchRole,
  onSelectClass,
  onJoinByCode,
  onOpenSchedule,
  onStartInstantClass,
  onOpenAdmin,
  onOpenAccountLogin,
  onOpenEditProfile,
  onOpenMessagesWithContact,
  onStartDirectCall,
  onLogout,
}: ClassLobbyProps) {
  const [joinCode, setJoinCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [selectedSubject, setSelectedSubject] = useState<ClassSubject>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [peopleQuery, setPeopleQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const visibleClasses = useMemo(
    () => filterClasses(classes, selectedSubject, searchQuery),
    [classes, selectedSubject, searchQuery]
  );

  const matchingPeople = useMemo(() => {
    const list = filterContactsForMessaging(contacts, peopleQuery, userName);
    return peopleQuery.trim() ? list : list.slice(0, 6);
  }, [contacts, peopleQuery, userName]);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const result = validateMeetingCode(joinCode);
    if (!result.valid) {
      setCodeError(result.error ?? 'Invalid class code.');
      return;
    }
    setCodeError('');
    onJoinByCode(result.normalized);
  };

  const handleCopyCode = (id: string, code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((current) => (current === id ? null : current));
    }, 1800);
  };

  return (
    <div id="top" className="royal-gradient-canvas min-h-screen text-white flex flex-col">
      <Navbar
        onStartInstantClass={onStartInstantClass}
        onOpenSchedule={onOpenSchedule}
        onOpenAdmin={onOpenAdmin}
        onOpenMessages={() => onOpenMessagesWithContact()}
      />

      <main className="flex-1">
        {/* Hero Section */}
        <section className="mx-auto max-w-7xl px-4 pt-12 pb-16 sm:px-6 lg:px-8 lg:pt-16 lg:pb-20">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-stretch">
            <div className="animate-enter-up flex flex-col justify-center lg:col-span-6">
              <p className="text-sm font-bold tracking-wide text-[#FFD426]">
                Live Video Classrooms · Built for Teaching
              </p>

              <h1
                className="mt-3 font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-[3.5rem] lg:leading-[1.08]"
                style={{ textWrap: 'balance' }}
              >
                Energetic online classes that feel like the front row.
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-blue-100 sm:text-lg">
                Launch HD seminar rooms in one click, sketch on a live shared whiteboard, run instant
                student polls, and manage raised hands without clutter.
              </p>

              {/* Join by Class Code Form */}
              <form onSubmit={handleJoinSubmit} className="mt-8 max-w-xl">
                <label htmlFor="hero-join-code" className="sr-only">
                  Enter class code
                </label>
                <div className="flex flex-col gap-3 sm:flex-row">
                  <input
                    id="hero-join-code"
                    type="text"
                    value={joinCode}
                    onChange={(e) => {
                      setJoinCode(formatMeetingCode(e.target.value));
                      if (codeError) setCodeError('');
                    }}
                    placeholder="Enter code (e.g. DES-301-9A)"
                    className="flex-1 rounded-full border-2 border-[#0B0F1A] bg-white px-5 py-3.5 text-sm font-bold text-[#0B0F1A] placeholder:font-medium placeholder:text-slate-500 shadow-lg focus:outline-none focus:ring-2 focus:ring-[#FFD426]"
                  />
                  <button
                    type="submit"
                    className="pill-btn-gold inline-flex items-center justify-center gap-2 rounded-full px-7 py-3.5 text-sm font-extrabold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Join Class
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                {codeError && (
                  <p role="alert" className="mt-2 pl-3 text-sm font-bold text-[#FFD426]">
                    {codeError}
                  </p>
                )}
              </form>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onStartInstantClass}
                  className="inline-flex items-center gap-2 rounded-full border-2 border-white/35 bg-white/10 px-5 py-2.5 text-sm font-bold text-white backdrop-blur-sm transition-colors hover:bg-white/20 cursor-pointer"
                >
                  <Video className="h-4 w-4 text-[#FFD426]" aria-hidden="true" />
                  Start Instant Room
                </button>
                <button
                  type="button"
                  onClick={onOpenSchedule}
                  className="inline-flex items-center gap-2 rounded-full border-2 border-white/35 bg-white/10 px-5 py-2.5 text-sm font-bold text-white backdrop-blur-sm transition-colors hover:bg-white/20 cursor-pointer"
                >
                  <CalendarPlus className="h-4 w-4 text-[#FFD426]" aria-hidden="true" />
                  Schedule a Class
                </button>
                <button
                  type="button"
                  onClick={() => onOpenMessagesWithContact()}
                  data-testid="lobby-open-messages"
                  className="inline-flex items-center gap-2 rounded-full border-2 border-[#0B0F1A] bg-[#FFD426] px-5 py-2.5 text-sm font-extrabold text-[#0B0F1A] transition-colors hover:bg-[#FFE055] cursor-pointer"
                >
                  <MessageSquare className="h-4 w-4" aria-hidden="true" />
                  Messages &amp; Calls
                </button>
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  data-testid="lobby-open-admin"
                  className="inline-flex items-center gap-2 rounded-full border-2 border-white/35 bg-white/10 px-5 py-2.5 text-sm font-bold text-white backdrop-blur-sm transition-colors hover:bg-white/20 cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4 text-[#FFD426]" aria-hidden="true" />
                  {canAccessAdmin ? 'Admin Dashboard (Unlocked)' : 'Admin Dashboard'}
                </button>
              </div>

              {/* Active User Name & Photo Bar (Editable for All Users) + Owner Switch + Account Sign-In */}
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <div className="inline-flex items-center gap-2 rounded-full border-2 border-[#0B0F1A] bg-[#0B1C54] py-1 pr-3 pl-1.5">
                  <ProfileAvatar name={userName} avatarUrl={userAvatarUrl} size="sm" online showStatusDot />
                  <span
                    data-testid="lobby-active-user-name"
                    className="text-xs font-extrabold text-[#FFD426]"
                  >
                    {userName} · {userRole === 'Instructor' ? 'Teacher' : 'Student'}
                  </span>
                </div>

                <button
                  type="button"
                  data-testid="lobby-edit-profile-btn"
                  onClick={onOpenEditProfile}
                  className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-white px-3 py-1.5 text-xs font-extrabold text-[#0B0F1A] hover:bg-blue-50 cursor-pointer whitespace-nowrap"
                >
                  <Camera className="h-3.5 w-3.5 text-[#173BA8]" aria-hidden="true" />
                  Edit Name &amp; Photo
                </button>

                {canSwitchProfiles ? (
                  <div
                    role="group"
                    aria-label="Switch active profile between Lead Instructor and Seminar Student"
                    className="inline-flex flex-wrap items-center gap-1 rounded-full border-2 border-[#0B0F1A] bg-[#0B1C54] p-1"
                  >
                    <button
                      type="button"
                      data-testid="lobby-role-teacher"
                      onClick={() => onSwitchRole('Instructor')}
                      className={`rounded-full px-3.5 py-1 text-xs font-extrabold cursor-pointer transition-colors ${
                        userRole === 'Instructor'
                          ? 'bg-[#FFD426] text-[#0B0F1A]'
                          : 'text-blue-100 hover:text-white'
                      }`}
                    >
                      {PROFILE_PRESETS.Instructor.name} · {PROFILE_PRESETS.Instructor.label}
                    </button>
                    <button
                      type="button"
                      data-testid="lobby-role-student"
                      onClick={() => onSwitchRole('Student')}
                      className={`rounded-full px-3.5 py-1 text-xs font-extrabold cursor-pointer transition-colors ${
                        userRole === 'Student'
                          ? 'bg-[#FFD426] text-[#0B0F1A]'
                          : 'text-blue-100 hover:text-white'
                      }`}
                    >
                      {PROFILE_PRESETS.Student.name} · {PROFILE_PRESETS.Student.label}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    data-testid="lobby-unlock-profiles"
                    onClick={onOpenAdmin}
                    className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-white px-3 py-1.5 text-xs font-extrabold text-[#0B0F1A] hover:bg-blue-50 cursor-pointer whitespace-nowrap"
                  >
                    <Lock className="h-3.5 w-3.5 text-[#173BA8]" aria-hidden="true" />
                    <UserCheck className="h-3.5 w-3.5 text-[#173BA8]" aria-hidden="true" />
                    Owner Switch
                  </button>
                )}

                {adminAuthenticated ? (
                  <button
                    type="button"
                    data-testid="lobby-logout-button"
                    onClick={onLogout}
                    className="inline-flex items-center gap-1 rounded-full border border-white/30 bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    Sign Out
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="lobby-account-login"
                    onClick={onOpenAccountLogin}
                    className="inline-flex items-center gap-1 rounded-full border border-white/30 bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20 cursor-pointer"
                  >
                    Account Sign-In
                  </button>
                )}
              </div>
            </div>

            {/* Right Visual Showcase Card */}
            <div className="animate-enter-up-delay lg:col-span-6 flex">
              <div className="yellow-card flex w-full flex-col justify-between overflow-hidden rounded-3xl p-4 sm:p-5">
                <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border-2 border-[#0B0F1A] bg-[#0B1C54]">
                  {!heroImgFailed ? (
                    <img
                      src={classes[0]?.status === 'live' ? INSTRUCTOR_STAGE_IMAGE : HERO_STUDIO_IMAGE}
                      alt="Instructor teaching a live interactive class on BrightHall"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-[#102A7A] p-6 text-center text-white">
                      <span className="font-display text-xl font-bold">Live Interactive Classroom</span>
                    </div>
                  )}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
                  <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between gap-2 text-white">
                    <span className="text-sm font-bold truncate">
                      {classes[0]?.title ?? 'Visual Systems & Editorial Design'}
                    </span>
                    <span className="font-mono text-xs font-semibold text-[#FFD426] shrink-0 tabular-nums">
                      {classes[0]?.enrolledCount ?? 28} in room
                    </span>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 px-1">
                  <div>
                    <p className="font-display text-lg font-extrabold text-[#0B0F1A]">
                      {classes[0]?.instructor ?? 'Prof. Elena Vance'}
                    </p>
                    <p className="text-xs font-semibold text-[#1E293B]">
                      {classes[0]?.subject ?? 'Design'} · {classes[0]?.scheduleLabel ?? 'Live Now'} ·{' '}
                      <span className="font-mono">{classes[0]?.code ?? 'DES-301-9A'}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => classes[0] && onSelectClass(classes[0])}
                    className="inline-flex items-center gap-2 rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] px-5 py-2.5 text-sm font-extrabold text-white transition-colors hover:bg-[#1E40AF] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Enter Live Class
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Find People to Message & Call (Home Search Bar) */}
        <section
          id="people-directory"
          data-testid="home-people-directory"
          className="border-t border-white/15 bg-[#0A1A52]/80 py-10 sm:py-12"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <h2 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                  Find People to Message &amp; Call
                </h2>
                <p className="mt-1 text-sm text-blue-100">
                  Search students and instructors by name, role, or subject to start a real chat or live call.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  data-testid="home-edit-profile-btn"
                  onClick={onOpenEditProfile}
                  className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-white px-4 py-2 text-xs font-extrabold text-[#0B0F1A] hover:bg-blue-50 cursor-pointer whitespace-nowrap"
                >
                  <Camera className="h-3.5 w-3.5 text-[#173BA8]" aria-hidden="true" />
                  Set Your Name &amp; Photo
                </button>
                <button
                  type="button"
                  onClick={() => onOpenMessagesWithContact()}
                  className="pill-btn-gold inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold cursor-pointer whitespace-nowrap"
                >
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  Open Messages
                </button>
              </div>
            </div>

            <div className="mt-5 relative max-w-2xl">
              <Search
                className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-slate-500"
                aria-hidden="true"
              />
              <label htmlFor="home-people-search" className="sr-only">
                Search people to message or call
              </label>
              <input
                id="home-people-search"
                data-testid="home-people-search"
                type="search"
                value={peopleQuery}
                onChange={(e) => setPeopleQuery(e.target.value)}
                placeholder="Search people by name, role, or subject to message or call..."
                className="w-full rounded-full border-2 border-[#0B0F1A] bg-white py-3 pr-5 pl-11 text-sm font-semibold text-[#0B0F1A] placeholder:text-slate-500 shadow-lg focus:outline-none focus:ring-2 focus:ring-[#FFD426]"
              />
            </div>

            {contactsLoading ? (
              <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {[0, 1, 2].map((idx) => (
                  <div
                    key={idx}
                    className="yellow-card h-36 animate-pulse rounded-3xl p-5 opacity-80"
                  />
                ))}
              </div>
            ) : matchingPeople.length === 0 ? (
              <div className="yellow-card mt-6 rounded-3xl p-6 text-center">
                <p className="font-display text-lg font-extrabold text-[#0B0F1A]">
                  No people match &ldquo;{peopleQuery}&rdquo;
                </p>
                <p className="mt-1 text-sm font-medium text-[#1E293B]">
                  Open Messages &amp; Calls to add someone new to the directory or clear your search.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                  {peopleQuery && (
                    <button
                      type="button"
                      onClick={() => setPeopleQuery('')}
                      className="rounded-full border-2 border-[#0B0F1A] bg-white px-4 py-2 text-xs font-extrabold text-[#0B0F1A] hover:bg-blue-50 cursor-pointer"
                    >
                      Clear Search
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenMessagesWithContact()}
                    className="rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1E40AF] cursor-pointer"
                  >
                    Open Messages &amp; Directory
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {matchingPeople.map((person) => (
                  <article
                    key={person.id}
                    data-testid={`home-person-card-${person.name}`}
                    className="yellow-card flex flex-col justify-between gap-4 rounded-3xl p-5"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <ProfileAvatar
                        name={person.name}
                        avatarUrl={person.avatarUrl}
                        size="lg"
                        online={Boolean(person.online)}
                        showStatusDot
                      />
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate font-display text-base font-extrabold text-[#0B0F1A]">
                          {person.name}
                        </h3>
                        <p className="truncate text-xs font-bold text-[#173BA8]">
                          {person.role} · {person.online ? 'Online' : 'Offline'}
                        </p>
                        <p className="truncate text-xs font-medium text-[#1E293B]">
                          {person.grade} · {person.currentHandled}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-[#0B0F1A]/15 pt-3">
                      <button
                        type="button"
                        data-testid={`home-msg-${person.name}`}
                        onClick={() => onOpenMessagesWithContact(person.name)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] px-3 py-2 text-xs font-extrabold text-white hover:bg-[#1E40AF] cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                        Message
                      </button>
                      <button
                        type="button"
                        data-testid={`home-audio-${person.name}`}
                        onClick={() => onStartDirectCall(person, 'audio')}
                        aria-label={`Audio call ${person.name}`}
                        className="inline-flex items-center justify-center gap-1 rounded-full border-2 border-[#0B0F1A] bg-white px-3 py-2 text-xs font-extrabold text-[#0B0F1A] hover:bg-emerald-50 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Phone className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                        Audio
                      </button>
                      <button
                        type="button"
                        data-testid={`home-video-${person.name}`}
                        onClick={() => onStartDirectCall(person, 'video')}
                        aria-label={`Video call ${person.name}`}
                        className="inline-flex items-center justify-center gap-1 rounded-full border-2 border-[#0B0F1A] bg-white px-3 py-2 text-xs font-extrabold text-[#0B0F1A] hover:bg-blue-50 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Video className="h-3.5 w-3.5 text-[#173BA8]" aria-hidden="true" />
                        Video
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Live Admin Announcements Board */}
        {announcements.length > 0 && (
          <section
            id="announcements"
            data-testid="lobby-announcements"
            className="border-t border-white/15 bg-[#0A1A52]/75 py-12"
          >
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#0B0F1A] bg-[#FFD426] text-[#0B0F1A]">
                    <Megaphone className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="font-display text-2xl font-extrabold text-white sm:text-3xl">
                      Class Announcements
                    </h2>
                    <p className="text-xs font-medium text-blue-100">
                      Posted directly from the Admin Control Center
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="rounded-full border-2 border-[#0B0F1A] bg-white px-4 py-2 text-xs font-extrabold text-[#0B0F1A] hover:bg-blue-50 cursor-pointer"
                >
                  Manage Announcements
                </button>
              </div>

              <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {announcements.map((ann) => (
                  <article
                    key={ann.id}
                    data-testid={`lobby-announcement-${ann.id}`}
                    className="yellow-card flex flex-col justify-between rounded-3xl p-5"
                  >
                    <div>
                      <p className="text-xs font-bold text-[#173BA8]">
                        {ann.priority} · {ann.author} · {ann.createdAt}
                      </p>
                      <h3 className="mt-2 font-display text-lg font-extrabold text-[#0B0F1A]">
                        {ann.title}
                      </h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-[#1E293B]">
                        {ann.message}
                      </p>
                    </div>

                    {ann.attachmentDataUrl && (
                      <div className="mt-4 overflow-hidden rounded-2xl border-2 border-[#0B0F1A] bg-white p-1.5">
                        {ann.attachmentDataUrl.startsWith('data:image/') ? (
                          <img
                            src={ann.attachmentDataUrl}
                            alt={ann.attachmentName ?? ann.title}
                            className="max-h-40 w-full rounded-xl object-cover"
                          />
                        ) : (
                          <a
                            href={ann.attachmentDataUrl}
                            download={ann.attachmentName ?? 'attachment'}
                            className="inline-flex items-center gap-2 px-2 py-1 text-xs font-bold text-[#1D4ED8] hover:underline"
                          >
                            <FileText className="h-4 w-4" />
                            {ann.attachmentName ?? 'Download file'}
                          </a>
                        )}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Active & Upcoming Classes Grid */}
        <section
          id="classes"
          className="border-t border-white/15 bg-[#0D2266]/65 py-16 sm:py-20"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
              <div>
                <h2 className="font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                  Active &amp; Upcoming Classes
                </h2>
                <p className="mt-2 max-w-2xl text-sm text-blue-100 sm:text-base">
                  Jump directly into a live seminar or reserve your spot for upcoming workshops.
                </p>
              </div>

              <button
                type="button"
                onClick={onOpenSchedule}
                className="pill-btn-gold inline-flex items-center justify-center gap-2 self-start rounded-full px-5 py-2.5 text-sm font-extrabold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                Schedule Class
              </button>
            </div>

            {/* Filter Tabs & Search */}
            <div className="mt-8 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter classes by subject">
                {SUBJECT_TABS.map((subject) => {
                  const active = selectedSubject === subject;
                  return (
                    <button
                      key={subject}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedSubject(subject)}
                      className={`rounded-full border-2 px-4 py-2 text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        active
                          ? 'border-[#0B0F1A] bg-[#FFD426] text-[#0B0F1A]'
                          : 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                      }`}
                    >
                      {subject}
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full lg:w-80">
                <Search
                  className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-slate-500"
                  aria-hidden="true"
                />
                <label htmlFor="class-search" className="sr-only">
                  Search classes by title, instructor, or code
                </label>
                <input
                  id="class-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search class, instructor, or code"
                  className="w-full rounded-full border-2 border-[#0B0F1A] bg-white py-2.5 pr-4 pl-10 text-sm font-semibold text-[#0B0F1A] placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#FFD426]"
                />
              </div>
            </div>

            {/* Yellow Rounded Class Cards with Black Outlines */}
            {visibleClasses.length === 0 ? (
              <div className="yellow-card mt-10 rounded-3xl p-8 text-center">
                <p className="font-display text-xl font-extrabold text-[#0B0F1A]">
                  No classes match your filter
                </p>
                <p className="mt-1 text-sm font-medium text-[#1E293B]">
                  Try clearing your search or schedule a new class session right now.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSubject('All');
                    setSearchQuery('');
                  }}
                  className="mt-4 rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] px-5 py-2.5 text-sm font-bold text-white cursor-pointer hover:bg-[#1E40AF]"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {visibleClasses.map((session) => (
                  <article
                    key={session.id}
                    data-testid={`class-card-${session.id}`}
                    className="yellow-card yellow-card-interactive flex flex-col justify-between rounded-3xl p-6"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#173BA8]">
                        <span>
                          {session.subject} · {session.scheduleLabel}
                        </span>
                        <span className="font-mono tabular-nums text-[#0B0F1A]">
                          {session.durationMinutes} min
                        </span>
                      </div>

                      <h3 className="mt-2.5 font-display text-xl font-extrabold leading-snug text-[#0B0F1A]">
                        {session.title}
                      </h3>

                      <p className="mt-2 text-sm leading-relaxed text-[#1E293B]">
                        {session.description}
                      </p>
                    </div>

                    <div className="mt-6 border-t border-[#0B0F1A]/15 pt-4">
                      <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#1E293B]">
                        <span className="truncate">{session.instructor}</span>
                        <span className="tabular-nums shrink-0">
                          {session.activeCount && session.activeCount > 0
                            ? `${session.activeCount} live in room`
                            : `${session.enrolledCount} enrolled`}
                        </span>
                      </div>

                      <div className="mt-4 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopyCode(session.id, session.code)}
                          aria-label={`Copy class code ${session.code}`}
                          className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-white px-3.5 py-2 font-mono text-xs font-bold text-[#0B0F1A] hover:bg-blue-50 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {copiedId === session.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-700" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              {session.code}
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => onSelectClass(session)}
                          className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] px-5 py-2 text-xs font-extrabold text-white transition-colors hover:bg-[#1E40AF] cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {session.status === 'live' ? 'Join Live' : 'Open Room'}
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Classroom Tools Section */}
        <section id="tools" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="max-w-2xl">
            <h2 className="font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Everything required for live instruction
            </h2>
            <p className="mt-2 text-base text-blue-100">
              Built specifically for teachers and study cohorts instead of generic corporate calls.
            </p>
          </div>

          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {CLASSROOM_TOOLS.map((tool) => {
              const Icon = tool.icon;
              return (
                <div key={tool.number} className="yellow-card rounded-3xl p-6 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-[#173BA8]">
                        {tool.number}.
                      </span>
                      <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#0B0F1A] bg-white text-[#0B0F1A]">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </div>
                    </div>
                    <h3 className="mt-4 font-display text-lg font-extrabold text-[#0B0F1A]">
                      {tool.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#1E293B]">
                      {tool.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Quick Start Guide */}
        <section id="how-it-works" className="border-t border-white/15 bg-[#0A1A52]/70 py-14">
          <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 sm:px-6 md:flex-row md:items-center lg:px-8">
            <div>
              <h2 className="font-display text-2xl font-extrabold text-white sm:text-3xl">
                Ready to run your next live seminar?
              </h2>
              <p className="mt-1.5 text-sm text-blue-100 sm:text-base">
                Test audio and camera in the green room or open an instant classroom right now.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onStartInstantClass}
                className="pill-btn-gold rounded-full px-7 py-3 text-sm font-extrabold cursor-pointer whitespace-nowrap shrink-0"
              >
                Start Instant Class
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/15 bg-[#081542] py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-xs text-blue-200 sm:flex-row sm:px-6 lg:px-8">
          <span className="font-display text-sm font-extrabold text-white">BrightHall</span>
          <span>Live Online Classrooms · Interactive Whiteboard &amp; Student Polls</span>
          <span>© 2026 BrightHall Education</span>
        </div>
      </footer>
    </div>
  );
}

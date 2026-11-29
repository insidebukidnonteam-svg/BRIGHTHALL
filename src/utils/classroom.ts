import type {
  AnnouncementFormInput,
  ChatMessage,
  ClassPoll,
  ClassSession,
  ClassSubject,
  Participant,
  ParticipantRole,
  ScheduleFormInput,
} from '../types/classroom';

export function formatMeetingCode(raw: string): string {
  const cleaned = raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 9);

  if (cleaned.length <= 3) return cleaned;
  if (cleaned.length <= 6) return `${cleaned.slice(0, 3)}-${cleaned.slice(3)}`;
  return `${cleaned.slice(0, 3)}-${cleaned.slice(3, 6)}-${cleaned.slice(6)}`;
}

export function validateMeetingCode(code: string): { valid: boolean; error?: string; normalized: string } {
  const trimmed = code.trim().toUpperCase();
  if (!trimmed) {
    return { valid: false, error: 'Enter a class code to join.', normalized: '' };
  }
  const alphanumeric = trimmed.replace(/[^A-Z0-9]/g, '');
  if (alphanumeric.length < 4) {
    return {
      valid: false,
      error: 'Class code must be at least 4 letters or numbers.',
      normalized: trimmed,
    };
  }
  return { valid: true, normalized: formatMeetingCode(alphanumeric) };
}

export function generateMeetingCode(prefix = 'BH'): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const pick = (len: number) =>
    Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `${prefix.slice(0, 3).toUpperCase()}-${pick(3)}-${pick(2)}`;
}

export function canUserShareScreen(_role: ParticipantRole): boolean {
  return true;
}

export function buildInviteUrl(origin: string, code: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return `${cleanOrigin}/?room=${encodeURIComponent(code.trim().toUpperCase())}`;
}

export function parseRoomFromSearch(search: string): string | null {
  try {
    const params = new URLSearchParams(search);
    const room = params.get('room');
    if (!room) return null;
    const result = validateMeetingCode(room);
    return result.valid ? result.normalized : null;
  } catch {
    return null;
  }
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');

  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function getInitials(name: string): string {
  const honorifics = new Set(['prof', 'prof.', 'dr', 'dr.', 'mr', 'mr.', 'ms', 'ms.', 'mrs', 'mrs.']);
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((part) => Boolean(part) && !honorifics.has(part.toLowerCase()));
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function sortParticipants(participants: Participant[]): Participant[] {
  return [...participants].sort((a, b) => {
    if (Boolean(a.isScreenSharing) !== Boolean(b.isScreenSharing)) {
      return a.isScreenSharing ? -1 : 1;
    }
    if (a.role !== b.role) return a.role === 'Instructor' ? -1 : 1;
    if (a.isHandRaised !== b.isHandRaised) return a.isHandRaised ? -1 : 1;
    if (a.isSpeaking !== b.isSpeaking) return a.isSpeaking ? -1 : 1;
    if (Boolean(a.isSelf) !== Boolean(b.isSelf)) return a.isSelf ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export interface PollOptionResult {
  id: string;
  label: string;
  votes: number;
  percentage: number;
}

export function calculatePollResults(poll: ClassPoll): {
  totalVotes: number;
  results: PollOptionResult[];
} {
  const totalVotes = poll.options.reduce((sum, opt) => sum + Math.max(0, opt.votes), 0);
  const results = poll.options.map((opt) => {
    const votes = Math.max(0, opt.votes);
    const percentage = totalVotes === 0 ? 0 : Math.round((votes / totalVotes) * 100);
    return {
      id: opt.id,
      label: opt.label,
      votes,
      percentage,
    };
  });
  return { totalVotes, results };
}

export function filterClasses(
  classes: ClassSession[],
  subject: ClassSubject,
  query: string
): ClassSession[] {
  const normalizedQuery = query.trim().toLowerCase();
  return classes.filter((session) => {
    const matchesSubject = subject === 'All' || session.subject === subject;
    if (!matchesSubject) return false;
    if (!normalizedQuery) return true;
    return (
      session.title.toLowerCase().includes(normalizedQuery) ||
      session.instructor.toLowerCase().includes(normalizedQuery) ||
      session.code.toLowerCase().includes(normalizedQuery) ||
      session.subject.toLowerCase().includes(normalizedQuery)
    );
  });
}

export function validateScheduleForm(input: ScheduleFormInput): {
  valid: boolean;
  errors: Partial<Record<keyof ScheduleFormInput, string>>;
} {
  const errors: Partial<Record<keyof ScheduleFormInput, string>> = {};

  if (input.title.trim().length < 3) {
    errors.title = 'Class title must be at least 3 characters.';
  }
  if (input.instructor.trim().length < 2) {
    errors.instructor = 'Instructor name is required.';
  }
  if (!input.scheduleLabel.trim()) {
    errors.scheduleLabel = 'Provide a date and start time.';
  }
  if (!Number.isFinite(input.durationMinutes) || input.durationMinutes < 15 || input.durationMinutes > 240) {
    errors.durationMinutes = 'Duration must be between 15 and 240 minutes.';
  }
  if (input.description.trim().length < 8) {
    errors.description = 'Add a short syllabus note (at least 8 characters).';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function createChatMessage(params: {
  senderName: string;
  senderRole: ParticipantRole;
  text: string;
  isSelf?: boolean;
  now?: Date;
}): ChatMessage | null {
  const cleanText = params.text.trim();
  if (!cleanText) return null;

  const date = params.now ?? new Date();
  const hours = date.getHours();
  const mins = String(date.getMinutes()).padStart(2, '0');
  const period = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;

  return {
    id: `msg-${date.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
    senderName: params.senderName.trim() || 'Student',
    senderRole: params.senderRole,
    text: cleanText,
    timestamp: `${hour12}:${mins} ${period}`,
    isSelf: params.isSelf,
  };
}

export function validateAnnouncementForm(input: AnnouncementFormInput): {
  valid: boolean;
  errors: Partial<Record<keyof AnnouncementFormInput, string>>;
} {
  const errors: Partial<Record<keyof AnnouncementFormInput, string>> = {};

  if (input.title.trim().length < 3) {
    errors.title = 'Announcement title must be at least 3 characters.';
  }
  if (input.message.trim().length < 6) {
    errors.message = 'Announcement message must be at least 6 characters.';
  }
  if (input.author.trim().length < 2) {
    errors.author = 'Author name is required.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function isScreenTrackEvent(params: {
  streamId: string;
  trackKind: string;
  trackLabel: string;
  peerId: string;
  screenSharerId: string | null;
  expectedScreenStreamId: string | null;
  knownCameraStreamId: string | null;
}): boolean {
  if (params.expectedScreenStreamId && params.streamId === params.expectedScreenStreamId) {
    return true;
  }
  if (
    params.screenSharerId &&
    params.peerId === params.screenSharerId &&
    params.trackKind === 'video'
  ) {
    if (params.knownCameraStreamId && params.streamId !== params.knownCameraStreamId) {
      return true;
    }
    const label = params.trackLabel.toLowerCase();
    if (
      label.includes('screen') ||
      label.includes('window') ||
      label.includes('monitor') ||
      label.includes('display') ||
      label.includes('web-contents')
    ) {
      return true;
    }
  }
  return false;
}

export function nextUnreadChatCount(params: {
  currentUnread: number;
  isChatOpen: boolean;
  isFromSelf: boolean;
}): number {
  if (params.isChatOpen) return 0;
  if (params.isFromSelf) return Math.max(0, params.currentUnread);
  return Math.max(0, params.currentUnread) + 1;
}

export const PROFILE_PRESETS: Record<ParticipantRole, { name: string; role: ParticipantRole; label: string }> = {
  Instructor: {
    name: 'Lead Instructor',
    role: 'Instructor',
    label: 'Teacher',
  },
  Student: {
    name: 'Seminar Student',
    role: 'Student',
    label: 'Student',
  },
};

export function getProfileForRole(role: ParticipantRole): { name: string; role: ParticipantRole } {
  const preset = PROFILE_PRESETS[role];
  return { name: preset.name, role: preset.role };
}

export function validateAdminPasscode(
  passcode: string,
  confirmPasscode?: string
): { valid: boolean; error?: string } {
  const trimmed = passcode.trim();
  if (trimmed.length < 8) {
    return { valid: false, error: 'Admin passcode must be at least 8 characters.' };
  }
  if (confirmPasscode !== undefined && trimmed !== confirmPasscode.trim()) {
    return { valid: false, error: 'Passcodes do not match.' };
  }
  return { valid: true };
}

export function validateManagedUserForm(input: {
  name: string;
  username: string;
  role: string;
  passcode: string;
  grade?: string;
  currentHandled?: string;
  isEdit?: boolean;
}): {
  valid: boolean;
  errors: Partial<Record<'name' | 'username' | 'role' | 'passcode', string>>;
  normalizedUsername: string;
} {
  const errors: Partial<Record<'name' | 'username' | 'role' | 'passcode', string>> = {};
  const normalizedUsername = input.username.trim().toLowerCase();

  if (input.name.trim().length < 2) {
    errors.name = 'Full name must be at least 2 characters.';
  }
  if (!/^[a-z0-9._-]{3,32}$/.test(normalizedUsername)) {
    errors.username = 'Username must be 3-32 characters (letters, numbers, ., _, -).';
  }
  if (input.role !== 'student' && input.role !== 'teacher' && input.role !== 'admin') {
    errors.role = 'Choose Student, Teacher, or Admin.';
  }
  const pass = input.passcode.trim();
  if ((!input.isEdit || pass.length > 0) && pass.length < 8) {
    errors.passcode = 'Passcode must be at least 8 characters.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    normalizedUsername,
  };
}

export function canActorSwitchOwnerProfiles(
  auth: { authenticated?: boolean; canSwitchOwnerProfiles?: boolean } | null
): boolean {
  return Boolean(auth?.authenticated && auth?.canSwitchOwnerProfiles);
}

export function isSystemScreenShareBlock(params: {
  errorName: string;
  errorMessage: string;
  elapsedMs: number;
  featureAllowed?: boolean | null;
}): boolean {
  if (params.featureAllowed === false) return true;
  const name = params.errorName;
  const msg = params.errorMessage.toLowerCase();
  if (
    name === 'SecurityError' ||
    name === 'NotSupportedError' ||
    name === 'NotFoundError' ||
    msg.includes('by system') ||
    msg.includes('permissions policy') ||
    msg.includes('feature policy') ||
    msg.includes('disallowed') ||
    msg.includes('not supported') ||
    msg.includes('invalid state')
  ) {
    return true;
  }
  if ((name === 'NotAllowedError' || name === 'AbortError') && params.elapsedMs < 250) {
    return true;
  }
  return false;
}

export function sanitizeAvatarUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  if (trimmed.startsWith('/src/assets/images/') || trimmed.startsWith('/assets/')) {
    if (trimmed.includes('..') || /[\r\n<>"']/.test(trimmed)) return undefined;
    return trimmed.slice(0, 300);
  }

  const dataUrlMatch = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed);
  if (dataUrlMatch && trimmed.length <= 600_000) {
    return trimmed;
  }

  return undefined;
}

export function validateProfileInput(input: {
  name: string;
  grade?: string;
  currentHandled?: string;
}): { valid: boolean; error?: string; trimmedName: string } {
  const trimmedName = input.name.trim();
  if (trimmedName.length < 2) {
    return { valid: false, error: 'Please enter your name (at least 2 characters).', trimmedName };
  }
  if (trimmedName.length > 80) {
    return { valid: false, error: 'Name must be 80 characters or fewer.', trimmedName: trimmedName.slice(0, 80) };
  }
  return { valid: true, trimmedName };
}

export function filterContactsForMessaging(
  contacts: Array<{
    id: string;
    name: string;
    username?: string;
    role: string;
    grade: string;
    currentHandled: string;
    avatarUrl?: string;
    online?: boolean;
  }>,
  query: string,
  selfName?: string
) {
  const q = query.trim().toLowerCase();
  const selfLower = selfName?.trim().toLowerCase() ?? '';
  return contacts.filter((c) => {
    if (selfLower && c.name.trim().toLowerCase() === selfLower) {
      return false;
    }
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      (c.username ? c.username.toLowerCase().includes(q) : false) ||
      c.role.toLowerCase().includes(q) ||
      c.grade.toLowerCase().includes(q) ||
      c.currentHandled.toLowerCase().includes(q)
    );
  });
}

export function getConversationMessages<
  T extends { id: string; senderName: string; recipientName: string }
>(messages: T[], userA: string, userB: string): T[] {
  const a = userA.trim().toLowerCase();
  const b = userB.trim().toLowerCase();
  if (!a || !b) return [];
  const seen = new Set<string>();
  const result: T[] = [];
  for (const m of messages) {
    if (seen.has(m.id)) continue;
    const s = m.senderName.trim().toLowerCase();
    const r = m.recipientName.trim().toLowerCase();
    if ((s === a && r === b) || (s === b && r === a)) {
      seen.add(m.id);
      result.push(m);
    }
  }
  return result;
}

export function normalizeRegistrationOptions(items: unknown[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const trimmed = String(raw ?? '').trim().slice(0, 60);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
    if (out.length >= 50) break;
  }
  return out;
}

export function addRegistrationOption(
  current: string[],
  rawValue: string
): { valid: boolean; options: string[]; error?: string } {
  const value = rawValue.trim().slice(0, 60);
  if (value.length < 1) {
    return { valid: false, options: current, error: 'Enter a value before adding.' };
  }
  if (current.some((item) => item.trim().toLowerCase() === value.toLowerCase())) {
    return { valid: false, options: current, error: `"${value}" already exists.` };
  }
  if (current.length >= 50) {
    return { valid: false, options: current, error: 'Maximum of 50 options reached.' };
  }
  return { valid: true, options: [...current, value] };
}

export function renameRegistrationOption(
  current: string[],
  oldValue: string,
  rawNewValue: string
): { valid: boolean; options: string[]; renamedTo?: string; error?: string } {
  const next = rawNewValue.trim().slice(0, 60);
  if (next.length < 1) {
    return { valid: false, options: current, error: 'Option name cannot be empty.' };
  }
  const targetIdx = current.findIndex((item) => item === oldValue);
  if (targetIdx === -1) {
    return { valid: false, options: current, error: 'Option not found.' };
  }
  const duplicate = current.some(
    (item, idx) => idx !== targetIdx && item.trim().toLowerCase() === next.toLowerCase()
  );
  if (duplicate) {
    return { valid: false, options: current, error: `"${next}" already exists.` };
  }
  const updated = current.map((item, idx) => (idx === targetIdx ? next : item));
  return { valid: true, options: updated, renamedTo: next };
}

export function removeRegistrationOption(
  current: string[],
  targetValue: string
): { valid: boolean; options: string[]; error?: string } {
  if (current.length <= 1) {
    return { valid: false, options: current, error: 'At least one option must remain.' };
  }
  const updated = current.filter((item) => item !== targetValue);
  if (updated.length === current.length) {
    return { valid: false, options: current, error: 'Option not found.' };
  }
  return { valid: true, options: updated };
}

export function parseApiJsonPayload<T>(params: {
  ok: boolean;
  status: number;
  rawText: string;
  fallbackError: string;
}): { ok: boolean; status: number; data: T | null; error?: string } {
  let parsed: T | null = null;
  const trimmed = params.rawText.trim();
  if (trimmed) {
    try {
      parsed = JSON.parse(trimmed) as T;
    } catch {
      parsed = null;
    }
  }

  if (params.ok) {
    return { ok: true, status: params.status, data: parsed };
  }

  const parsedError =
    parsed && typeof parsed === 'object' && 'error' in parsed && typeof (parsed as { error?: unknown }).error === 'string'
      ? (parsed as { error: string }).error
      : undefined;

  if (parsedError) {
    return { ok: false, status: params.status, data: parsed, error: parsedError };
  }
  if (params.status === 413) {
    return {
      ok: false,
      status: params.status,
      data: parsed,
      error: 'Uploaded file or request payload is too large for the server limit.',
    };
  }
  if (params.status === 404) {
    return {
      ok: false,
      status: params.status,
      data: parsed,
      error: 'API endpoint not found (404). Verify backend routes are deployed.',
    };
  }
  return {
    ok: false,
    status: params.status,
    data: parsed,
    error: `${params.fallbackError} (HTTP ${params.status}).`,
  };
}

export async function readApiJson<T>(
  res: Response,
  fallbackError = 'Request failed'
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  let rawText = '';
  try {
    rawText = await res.text();
  } catch {
    rawText = '';
  }
  return parseApiJsonPayload<T>({
    ok: res.ok,
    status: res.status,
    rawText,
    fallbackError,
  });
}


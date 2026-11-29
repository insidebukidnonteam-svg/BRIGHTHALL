import crypto from 'crypto';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { WebSocket } from 'ws';
import { normalizeRegistrationOptions, sanitizeAvatarUrl } from '../utils/classroom.ts';

export type ClassSubject = 'Design' | 'Computer Science' | 'Mathematics' | 'Business';
export type ClassStatus = 'live' | 'upcoming';
export type ParticipantRole = 'Instructor' | 'Student';
export type AnnouncementPriority = 'Normal' | 'Important';
export type VoicePresetId = 'off' | 'soft-girl' | 'bright-girl' | 'sweet-high';
export type AccountRole = 'student' | 'teacher' | 'admin';

export interface ClassSession {
  id: string;
  code: string;
  title: string;
  instructor: string;
  subject: ClassSubject;
  scheduleLabel: string;
  durationMinutes: number;
  enrolledCount: number;
  status: ClassStatus;
  description: string;
}

export interface Announcement {
  id: string;
  title: string;
  message: string;
  author: string;
  priority: AnnouncementPriority;
  attachmentName?: string;
  attachmentDataUrl?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface RoomParticipant {
  id: string;
  name: string;
  role: ParticipantRole;
  isMuted: boolean;
  isCameraOn: boolean;
  isHandRaised: boolean;
  isSpeaking: boolean;
  isScreenSharing: boolean;
  voiceMode?: VoicePresetId;
  avatarUrl?: string;
  initials: string;
  accentHue: string;
}

export interface ChatMessage {
  id: string;
  senderId?: string;
  senderName: string;
  senderRole: ParticipantRole;
  text: string;
  timestamp: string;
}

export interface PollOption {
  id: string;
  label: string;
  votes: number;
}

export interface ClassPoll {
  id: string;
  question: string;
  options: PollOption[];
}

export interface WhiteboardStroke {
  id: string;
  color: string;
  width: number;
  points: { x: number; y: number }[];
}

export interface RoomState {
  code: string;
  startedAt: number;
  participants: Map<string, RoomParticipant>;
  sockets: Map<string, WebSocket>;
  messages: ChatMessage[];
  poll: ClassPoll | null;
  pollVotes: Map<string, string>;
  strokes: WhiteboardStroke[];
  screenSharerId: string | null;
  screenStreamId: string | null;
}

export interface StoredAdminCredential {
  adminName: string;
  salt: string;
  hash: string;
  claimedAt: string;
}

export interface ManagedUserRecord {
  id: string;
  name: string;
  username: string;
  role: AccountRole;
  grade: string;
  currentHandled: string;
  avatarUrl?: string;
  salt: string;
  hash: string;
  createdAt: string;
  createdBy: string;
}

export interface ManagedUserPublic {
  id: string;
  name: string;
  username: string;
  role: AccountRole;
  grade: string;
  currentHandled: string;
  avatarUrl?: string;
  createdAt: string;
  createdBy: string;
}

export interface DirectMessageRecord {
  id: string;
  senderName: string;
  senderRole?: string;
  senderAvatar?: string;
  recipientName: string;
  recipientAvatar?: string;
  text: string;
  createdAt: string;
  timestamp: string;
}

export interface CustomContactRecord {
  id: string;
  name: string;
  username?: string;
  role: string;
  grade: string;
  currentHandled: string;
  avatarUrl?: string;
  online?: boolean;
  createdAt: string;
}

export interface VerifiedSessionToken {
  sub: 'owner-admin' | 'managed-user';
  userId?: string;
  adminName: string;
  accountRole: AccountRole;
  canSwitchOwnerProfiles: boolean;
  iat: number;
  exp: number;
  jti: string;
}

export const DEFAULT_CLASSES: ClassSession[] = [
  {
    id: 'class-des-301',
    code: 'DES-301-9A',
    title: 'Visual Systems & Editorial Design',
    instructor: 'Prof. Elena Vance',
    subject: 'Design',
    scheduleLabel: 'Live Now',
    durationMinutes: 60,
    enrolledCount: 28,
    status: 'live',
    description: 'Live critique of responsive grid systems, typographic contrast, and layout rhythm.',
  },
  {
    id: 'class-cs-204',
    code: 'CSC-204-2B',
    title: 'Distributed Systems Architecture',
    instructor: 'Dr. Marcus Chen',
    subject: 'Computer Science',
    scheduleLabel: 'Live Now',
    durationMinutes: 75,
    enrolledCount: 42,
    status: 'live',
    description: 'Consensus protocols, fault tolerance, and interactive sequence tracing on the whiteboard.',
  },
  {
    id: 'class-mth-118',
    code: 'MTH-118-4C',
    title: 'Applied Linear Algebra Lab',
    instructor: 'Dr. Nadia Patel',
    subject: 'Mathematics',
    scheduleLabel: 'Today · 2:30 PM',
    durationMinutes: 50,
    enrolledCount: 31,
    status: 'upcoming',
    description: 'Matrix transformations, eigenvalues, and geometric intuition with live problem sets.',
  },
  {
    id: 'class-bus-410',
    code: 'BUS-410-7D',
    title: 'Product Strategy & Venture Studio',
    instructor: 'Prof. Julian Brooks',
    subject: 'Business',
    scheduleLabel: 'Today · 4:15 PM',
    durationMinutes: 60,
    enrolledCount: 24,
    status: 'upcoming',
    description: 'Case study workshop on pricing architecture, retention metrics, and founder pitches.',
  },
  {
    id: 'class-des-215',
    code: 'DES-215-1F',
    title: 'Motion & Interaction Craft',
    instructor: 'Prof. Elena Vance',
    subject: 'Design',
    scheduleLabel: 'Tomorrow · 10:00 AM',
    durationMinutes: 60,
    enrolledCount: 19,
    status: 'upcoming',
    description: 'Spring physics, micro-interaction timing curves, and accessible motion patterns.',
  },
  {
    id: 'class-cs-350',
    code: 'CSC-350-8K',
    title: 'Human-Centered AI Interfaces',
    instructor: 'Dr. Marcus Chen',
    subject: 'Computer Science',
    scheduleLabel: 'Tomorrow · 1:00 PM',
    durationMinutes: 90,
    enrolledCount: 37,
    status: 'upcoming',
    description: 'Designing transparent feedback loops, evaluation rubrics, and collaborative workspaces.',
  },
];

export const DEFAULT_GRADES = ['Grade 9', 'Grade 10', 'Grade 11', 'Grade 12', 'College Year 1', 'College Year 2'];
export const DEFAULT_HANDLED = ['Mathematics', 'Computer Science', 'Science', 'Business', 'UI/UX Design', 'General Studies'];

export function isServerlessEnv(): boolean {
  return Boolean(process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME);
}

export function resolveSeedDataDir(): string {
  const candidates = [
    path.resolve(process.cwd(), 'data'),
    path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../data'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return candidates[0];
}

export function resolveDataDir(): string {
  if (process.env.BRIGHTHALL_DATA_DIR?.trim()) {
    const customDir = path.resolve(process.env.BRIGHTHALL_DATA_DIR.trim());
    if (!fs.existsSync(customDir)) {
      fs.mkdirSync(customDir, { recursive: true });
    }
    return customDir;
  }

  const seedDir = resolveSeedDataDir();
  if (!isServerlessEnv()) {
    try {
      if (!fs.existsSync(seedDir)) {
        fs.mkdirSync(seedDir, { recursive: true });
      }
      fs.accessSync(seedDir, fs.constants.W_OK);
      return seedDir;
    } catch {
      // Fall back to OS temp directory when project directory is read-only
    }
  }

  const tmpDir = path.join(os.tmpdir(), 'brighthall-data');
  try {
    if (!fs.existsSync(tmpDir)) {
      fs.mkdirSync(tmpDir, { recursive: true });
    }
    if (fs.existsSync(seedDir)) {
      for (const file of fs.readdirSync(seedDir)) {
        if (!file.endsWith('.json')) continue;
        const dest = path.join(tmpDir, file);
        if (!fs.existsSync(dest)) {
          fs.copyFileSync(path.join(seedDir, file), dest);
        }
      }
    }
  } catch {
    // Ignore filesystem errors during tmp fallback initialization
  }
  return tmpDir;
}

export function formatServerTime(): string {
  const date = new Date();
  const hours = date.getHours();
  const mins = String(date.getMinutes()).padStart(2, '0');
  const period = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${mins} ${period}`;
}

export function serializePoll(room: RoomState): ClassPoll | null {
  if (!room.poll) return null;
  const counts = new Map<string, number>();
  for (const opt of room.poll.options) {
    counts.set(opt.id, 0);
  }
  for (const chosenOptId of room.pollVotes.values()) {
    if (counts.has(chosenOptId)) {
      counts.set(chosenOptId, (counts.get(chosenOptId) ?? 0) + 1);
    }
  }
  return {
    id: room.poll.id,
    question: room.poll.question,
    options: room.poll.options.map((opt) => ({
      ...opt,
      votes: counts.get(opt.id) ?? 0,
    })),
  };
}

export interface BrightHallRuntimeHooks {
  onBroadcastGlobal?: (event: Record<string, unknown>) => void;
  onBroadcastRoom?: (room: RoomState, event: Record<string, unknown>, excludeId?: string) => void;
  getOnlineNameSet?: () => Set<string>;
}

export interface BrightHallServerContext {
  app: Express;
  dataDir: string;
  rooms: Map<string, RoomState>;
  getOrCreateRoom: (code: string) => RoomState;
  verifySessionTokenRaw: (token: string | undefined) => VerifiedSessionToken | null;
  getStoredAdminAuth: () => StoredAdminCredential | null;
  buildMergedContacts: () => CustomContactRecord[];
  upsertDirectoryContact: (input: {
    name: string;
    role?: string;
    grade?: string;
    currentHandled?: string;
    avatarUrl?: string;
    clearAvatar?: boolean;
  }) => CustomContactRecord | null;
  appendDirectMessage: (input: {
    senderName: string;
    senderRole?: string;
    senderAvatar?: string;
    recipientName: string;
    recipientAvatar?: string;
    text: string;
  }) => DirectMessageRecord | null;
  serializeRoomSnapshot: (room: RoomState) => Record<string, unknown>;
}

interface PersistedRoomSnapshot {
  code: string;
  startedAt: number;
  participants: RoomParticipant[];
  messages: ChatMessage[];
  poll: ClassPoll | null;
  pollVotes: [string, string][];
  strokes: WhiteboardStroke[];
  screenSharerId: string | null;
  screenStreamId: string | null;
}

export function createBrightHallApp(hooks: BrightHallRuntimeHooks = {}): BrightHallServerContext {
  const DATA_DIR = resolveDataDir();
  const CLASSES_FILE = path.join(DATA_DIR, 'classes.json');
  const ANNOUNCEMENTS_FILE = path.join(DATA_DIR, 'announcements.json');
  const ADMIN_AUTH_FILE = path.join(DATA_DIR, 'admin-auth.json');
  const USERS_FILE = path.join(DATA_DIR, 'users.json');
  const GRADES_FILE = path.join(DATA_DIR, 'grades.json');
  const HANDLED_FILE = path.join(DATA_DIR, 'handled.json');
  const DIRECT_MESSAGES_FILE = path.join(DATA_DIR, 'direct-messages.json');
  const CONTACTS_FILE = path.join(DATA_DIR, 'contacts.json');
  const ROOMS_FILE = path.join(DATA_DIR, 'rooms.json');

  const SESSION_SECRET =
    process.env.ADMIN_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
  const revokedTokenIds = new Map<string, number>();

  function getEnvAdminPasscode(): string {
    return process.env.ADMIN_ACCESS_CODE?.trim() ?? '';
  }

  function hashPasscodeScrypt(passcode: string, salt: string): string {
    return crypto.scryptSync(passcode, salt, 64).toString('hex');
  }

  function safeEqualStrings(a: string, b: string): boolean {
    const hashA = crypto.createHash('sha256').update(a).digest();
    const hashB = crypto.createHash('sha256').update(b).digest();
    return crypto.timingSafeEqual(hashA, hashB);
  }

  function ensureDataDir() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  }

  function loadAdminCredential(): StoredAdminCredential | null {
    try {
      if (fs.existsSync(ADMIN_AUTH_FILE)) {
        const raw = fs.readFileSync(ADMIN_AUTH_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<StoredAdminCredential>;
        if (parsed.salt && parsed.hash && parsed.adminName) {
          return {
            adminName: String(parsed.adminName),
            salt: String(parsed.salt),
            hash: String(parsed.hash),
            claimedAt: String(parsed.claimedAt ?? ''),
          };
        }
      }
    } catch {
      // Ignore read errors
    }
    return null;
  }

  function persistAdminCredential(cred: StoredAdminCredential) {
    ensureDataDir();
    fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(cred, null, 2), 'utf-8');
  }

  function loadManagedUsers(): ManagedUserRecord[] {
    try {
      if (fs.existsSync(USERS_FILE)) {
        const raw = fs.readFileSync(USERS_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as ManagedUserRecord[];
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (u) => u && u.id && u.username && u.name && u.salt && u.hash && u.role
          );
        }
      }
    } catch {
      // Fallback to empty list
    }
    return [];
  }

  function persistManagedUsers(list: ManagedUserRecord[]) {
    try {
      ensureDataDir();
      fs.writeFileSync(USERS_FILE, JSON.stringify(list, null, 2), 'utf-8');
    } catch {
      // Ignore disk errors
    }
  }

  function toPublicUser(user: ManagedUserRecord): ManagedUserPublic {
    return {
      id: user.id,
      name: user.name,
      username: user.username,
      role: user.role,
      grade: user.grade ?? 'Grade 10',
      currentHandled: user.currentHandled ?? 'General Studies',
      avatarUrl: user.avatarUrl,
      createdAt: user.createdAt,
      createdBy: user.createdBy,
    };
  }

  function loadGrades(): string[] {
    try {
      if (fs.existsSync(GRADES_FILE)) {
        const raw = fs.readFileSync(GRADES_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as string[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((s) => String(s).trim()).filter(Boolean);
        }
      }
    } catch {
      // Fallback
    }
    return [...DEFAULT_GRADES];
  }

  function persistGrades(list: string[]) {
    try {
      ensureDataDir();
      fs.writeFileSync(GRADES_FILE, JSON.stringify(list, null, 2), 'utf-8');
    } catch {
      // Ignore disk errors
    }
  }

  function loadHandled(): string[] {
    try {
      if (fs.existsSync(HANDLED_FILE)) {
        const raw = fs.readFileSync(HANDLED_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as string[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((s) => String(s).trim()).filter(Boolean);
        }
      }
    } catch {
      // Fallback
    }
    return [...DEFAULT_HANDLED];
  }

  function persistHandled(list: string[]) {
    try {
      ensureDataDir();
      fs.writeFileSync(HANDLED_FILE, JSON.stringify(list, null, 2), 'utf-8');
    } catch {
      // Ignore disk errors
    }
  }

  function loadClasses(): ClassSession[] {
    try {
      if (fs.existsSync(CLASSES_FILE)) {
        const raw = fs.readFileSync(CLASSES_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as ClassSession[];
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch {
      // Fallback
    }
    return [...DEFAULT_CLASSES];
  }

  function persistClasses(classes: ClassSession[]) {
    try {
      ensureDataDir();
      fs.writeFileSync(CLASSES_FILE, JSON.stringify(classes, null, 2), 'utf-8');
    } catch {
      // Ignore disk errors
    }
  }

  function loadAnnouncements(): Announcement[] {
    try {
      if (fs.existsSync(ANNOUNCEMENTS_FILE)) {
        const raw = fs.readFileSync(ANNOUNCEMENTS_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as Announcement[];
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch {
      // Fallback
    }
    return [];
  }

  function persistAnnouncements(list: Announcement[]) {
    try {
      ensureDataDir();
      fs.writeFileSync(ANNOUNCEMENTS_FILE, JSON.stringify(list, null, 2), 'utf-8');
    } catch {
      // Ignore disk errors
    }
  }

  function loadDirectMessages(): DirectMessageRecord[] {
    try {
      if (fs.existsSync(DIRECT_MESSAGES_FILE)) {
        const raw = fs.readFileSync(DIRECT_MESSAGES_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as DirectMessageRecord[];
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch {
      // Fallback
    }
    return [];
  }

  function persistDirectMessages(list: DirectMessageRecord[]) {
    try {
      ensureDataDir();
      fs.writeFileSync(DIRECT_MESSAGES_FILE, JSON.stringify(list, null, 2), 'utf-8');
    } catch {
      // Ignore disk errors
    }
  }

  function loadCustomContacts(): CustomContactRecord[] {
    try {
      if (fs.existsSync(CONTACTS_FILE)) {
        const raw = fs.readFileSync(CONTACTS_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as CustomContactRecord[];
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch {
      // Fallback
    }
    return [
      {
        id: 'contact-elena',
        name: 'Prof. Elena Vance',
        role: 'Teacher',
        grade: 'Faculty',
        currentHandled: 'Visual Systems & Editorial Design',
        avatarUrl: '/src/assets/images/instructor_stage_lead_1795869542274.jpg',
        online: false,
        createdAt: formatServerTime(),
      },
      {
        id: 'contact-marcus',
        name: 'Dr. Marcus Chen',
        role: 'Teacher',
        grade: 'Faculty',
        currentHandled: 'Computer Science',
        avatarUrl: '/src/assets/images/participant_lucas_video_1795869543522.jpg',
        online: false,
        createdAt: formatServerTime(),
      },
      {
        id: 'contact-nadia',
        name: 'Dr. Nadia Patel',
        role: 'Teacher',
        grade: 'Faculty',
        currentHandled: 'Mathematics',
        avatarUrl: '/src/assets/images/participant_priya_video_1795869542583.jpg',
        online: false,
        createdAt: formatServerTime(),
      },
      {
        id: 'contact-devon',
        name: 'Devon Miller',
        role: 'Student',
        grade: 'College Year 1',
        currentHandled: 'Computer Science',
        avatarUrl: '/src/assets/images/participant_devon_video_1795869542097.jpg',
        online: false,
        createdAt: formatServerTime(),
      },
    ];
  }

  function persistCustomContacts(list: CustomContactRecord[]) {
    try {
      ensureDataDir();
      fs.writeFileSync(CONTACTS_FILE, JSON.stringify(list, null, 2), 'utf-8');
    } catch {
      // Ignore disk errors
    }
  }

  let scheduledClasses: ClassSession[] = loadClasses();
  let announcements: Announcement[] = loadAnnouncements();
  let storedAdminAuth: StoredAdminCredential | null = loadAdminCredential();
  let managedUsers: ManagedUserRecord[] = loadManagedUsers();
  let directMessages: DirectMessageRecord[] = loadDirectMessages();
  let customContacts: CustomContactRecord[] = loadCustomContacts();
  const rooms = new Map<string, RoomState>();

  function loadRoomsFromDisk() {
    if (!isServerlessEnv()) return;
    try {
      if (!fs.existsSync(ROOMS_FILE)) return;
      const raw = fs.readFileSync(ROOMS_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Record<string, PersistedRoomSnapshot>;
      if (!parsed || typeof parsed !== 'object') return;
      for (const [code, snap] of Object.entries(parsed)) {
        if (!snap || !snap.code) continue;
        rooms.set(code, {
          code: snap.code,
          startedAt: typeof snap.startedAt === 'number' ? snap.startedAt : Date.now(),
          participants: new Map((snap.participants ?? []).map((p) => [p.id, p])),
          sockets: new Map(),
          messages: Array.isArray(snap.messages) ? snap.messages : [],
          poll: snap.poll ?? null,
          pollVotes: new Map(Array.isArray(snap.pollVotes) ? snap.pollVotes : []),
          strokes: Array.isArray(snap.strokes) ? snap.strokes : [],
          screenSharerId: snap.screenSharerId ?? null,
          screenStreamId: snap.screenStreamId ?? null,
        });
      }
    } catch {
      // Ignore disk errors
    }
  }

  function persistRoomsIfServerless() {
    if (!isServerlessEnv()) return;
    try {
      ensureDataDir();
      const out: Record<string, PersistedRoomSnapshot> = {};
      for (const [code, room] of rooms.entries()) {
        out[code] = {
          code: room.code,
          startedAt: room.startedAt,
          participants: Array.from(room.participants.values()),
          messages: room.messages,
          poll: room.poll,
          pollVotes: Array.from(room.pollVotes.entries()),
          strokes: room.strokes,
          screenSharerId: room.screenSharerId,
          screenStreamId: room.screenStreamId,
        };
      }
      fs.writeFileSync(ROOMS_FILE, JSON.stringify(out), 'utf-8');
    } catch {
      // Ignore disk errors
    }
  }

  function syncDiskStateIfServerless() {
    if (!isServerlessEnv()) return;
    if (fs.existsSync(CLASSES_FILE)) scheduledClasses = loadClasses();
    if (fs.existsSync(ANNOUNCEMENTS_FILE)) announcements = loadAnnouncements();
    if (fs.existsSync(ADMIN_AUTH_FILE)) storedAdminAuth = loadAdminCredential();
    if (fs.existsSync(USERS_FILE)) managedUsers = loadManagedUsers();
    if (fs.existsSync(DIRECT_MESSAGES_FILE)) directMessages = loadDirectMessages();
    if (fs.existsSync(CONTACTS_FILE)) customContacts = loadCustomContacts();
    loadRoomsFromDisk();
  }

  function getOrCreateRoom(code: string): RoomState {
    const normalized = code.trim().toUpperCase();
    const existing = rooms.get(normalized);
    if (existing) return existing;

    const created: RoomState = {
      code: normalized,
      startedAt: Date.now(),
      participants: new Map(),
      sockets: new Map(),
      messages: [],
      poll: {
        id: 'poll-initial',
        question: 'Which topic should we focus on next?',
        options: [
          { id: 'opt-1', label: 'Core Concepts Walkthrough', votes: 0 },
          { id: 'opt-2', label: 'Live Q&A & Examples', votes: 0 },
        ],
      },
      pollVotes: new Map(),
      strokes: [],
      screenSharerId: null,
      screenStreamId: null,
    };
    rooms.set(normalized, created);
    return created;
  }

  function serializeRoomSnapshot(room: RoomState): Record<string, unknown> {
    return {
      startedAt: room.startedAt,
      participants: Array.from(room.participants.values()),
      messages: room.messages,
      poll: serializePoll(room),
      strokes: room.strokes,
      screenSharerId: room.screenSharerId,
      screenStreamId: room.screenStreamId,
    };
  }

  function signSessionToken(params: {
    sub: 'owner-admin' | 'managed-user';
    userId?: string;
    adminName: string;
    accountRole: AccountRole;
    canSwitchOwnerProfiles: boolean;
  }): string {
    const now = Date.now();
    const payload: VerifiedSessionToken = {
      sub: params.sub,
      userId: params.userId,
      adminName: params.adminName,
      accountRole: params.accountRole,
      canSwitchOwnerProfiles: params.canSwitchOwnerProfiles,
      iat: now,
      exp: now + 8 * 60 * 60 * 1000,
      jti: crypto.randomUUID(),
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
    const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
    return `${encoded}.${sig}`;
  }

  function verifySessionTokenRaw(token: string | undefined): VerifiedSessionToken | null {
    if (!token) return null;
    const parts = token.trim().split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    if (!encoded || !sig) return null;

    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(encoded)
      .digest('base64url');

    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }

    try {
      const parsed = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf-8')
      ) as VerifiedSessionToken;
      if (
        (parsed.sub !== 'owner-admin' && parsed.sub !== 'managed-user') ||
        typeof parsed.exp !== 'number' ||
        parsed.exp <= Date.now()
      ) {
        return null;
      }
      if (revokedTokenIds.has(parsed.jti)) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  function verifyAdminTokenFromHeader(authHeader: string | undefined): VerifiedSessionToken | null {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    return verifySessionTokenRaw(authHeader.slice(7));
  }

  const getOnlineNameSet = (): Set<string> => {
    return hooks.getOnlineNameSet ? hooks.getOnlineNameSet() : new Set<string>();
  };

  const broadcastGlobal = (event: Record<string, unknown>) => {
    hooks.onBroadcastGlobal?.(event);
  };

  const broadcastRoom = (room: RoomState, event: Record<string, unknown>, excludeId?: string) => {
    hooks.onBroadcastRoom?.(room, event, excludeId);
  };

  const buildMergedContacts = (): CustomContactRecord[] => {
    const onlineSet = getOnlineNameSet();
    const byName = new Map<string, CustomContactRecord>();

    for (const c of customContacts) {
      byName.set(c.name.toLowerCase(), {
        ...c,
        online: onlineSet.has(c.name.toLowerCase()),
      });
    }

    for (const u of managedUsers) {
      const key = u.name.toLowerCase();
      const existing = byName.get(key);
      byName.set(key, {
        id: existing?.id ?? u.id,
        name: u.name,
        username: u.username,
        role: u.role === 'teacher' || u.role === 'admin' ? 'Teacher' : 'Student',
        grade: u.grade,
        currentHandled: u.currentHandled,
        avatarUrl: u.avatarUrl ?? existing?.avatarUrl,
        online: onlineSet.has(key),
        createdAt: u.createdAt,
      });
    }

    return Array.from(byName.values());
  };

  const upsertDirectoryContact = (input: {
    name: string;
    role?: string;
    grade?: string;
    currentHandled?: string;
    avatarUrl?: string;
    clearAvatar?: boolean;
  }): CustomContactRecord | null => {
    const cleanName = input.name.trim().slice(0, 80);
    if (cleanName.length < 2) return null;
    const key = cleanName.toLowerCase();
    const safeAvatar = sanitizeAvatarUrl(input.avatarUrl);
    const existing = customContacts.find((c) => c.name.toLowerCase() === key);
    if (existing) {
      if (input.role) existing.role = input.role;
      if (input.grade) existing.grade = input.grade;
      if (input.currentHandled) existing.currentHandled = input.currentHandled;
      if (input.clearAvatar) {
        existing.avatarUrl = undefined;
      } else if (safeAvatar) {
        existing.avatarUrl = safeAvatar;
      }
      persistCustomContacts(customContacts);
      return existing;
    }

    const created: CustomContactRecord = {
      id: `cnt-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      name: cleanName,
      role: input.role === 'Teacher' ? 'Teacher' : 'Student',
      grade: input.grade?.trim().slice(0, 50) || 'Member',
      currentHandled: input.currentHandled?.trim().slice(0, 80) || 'General Studies',
      avatarUrl: safeAvatar,
      online: getOnlineNameSet().has(key),
      createdAt: formatServerTime(),
    };
    customContacts = [created, ...customContacts];
    persistCustomContacts(customContacts);
    return created;
  };

  const appendDirectMessage = (input: {
    senderName: string;
    senderRole?: string;
    senderAvatar?: string;
    recipientName: string;
    recipientAvatar?: string;
    text: string;
  }): DirectMessageRecord | null => {
    syncDiskStateIfServerless();
    const senderName = String(input.senderName ?? '').trim().slice(0, 80);
    const senderRole = String(input.senderRole ?? 'Student').slice(0, 20);
    const senderAvatar = sanitizeAvatarUrl(input.senderAvatar);
    const recipientName = String(input.recipientName ?? '').trim().slice(0, 80);
    const recipientAvatar = sanitizeAvatarUrl(input.recipientAvatar);
    const text = String(input.text ?? '').trim().slice(0, 2000);

    if (!senderName || senderName.length < 2 || !recipientName || !text) return null;

    upsertDirectoryContact({
      name: senderName,
      role: senderRole === 'Teacher' || senderRole === 'Instructor' ? 'Teacher' : 'Student',
      avatarUrl: senderAvatar,
    });

    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const newMsg: DirectMessageRecord = {
      id: `dm-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      senderName,
      senderRole,
      senderAvatar,
      recipientName,
      recipientAvatar,
      text,
      createdAt: formatServerTime(),
      timestamp: timeStr,
    };

    directMessages.push(newMsg);
    persistDirectMessages(directMessages);

    broadcastGlobal({ type: 'dm:received', message: newMsg });
    broadcastGlobal({ type: 'contacts:updated', contacts: buildMergedContacts() });
    return newMsg;
  };

  const getClassesWithCounts = () =>
    scheduledClasses.map((cls) => {
      const activeRoom = rooms.get(cls.code.toUpperCase());
      const liveCount = activeRoom ? activeRoom.participants.size : 0;
      return {
        ...cls,
        activeCount: liveCount,
      };
    });

  const requireAdmin = (req: Request, res: Response, next: NextFunction) => {
    const verified = verifyAdminTokenFromHeader(req.headers.authorization);
    if (!verified) {
      res.status(401).json({ error: 'Authorized admin sign-in required.' });
      return;
    }
    if (verified.accountRole !== 'admin') {
      res.status(403).json({ error: 'Admin privileges required for this action.' });
      return;
    }
    next();
  };

  const buildAuthStatus = (verified: VerifiedSessionToken | null) => {
    const envCode = getEnvAdminPasscode();
    const bootstrapRequired = !envCode && !storedAdminAuth;
    return {
      bootstrapRequired,
      configured: Boolean(envCode || storedAdminAuth),
      authenticated: Boolean(verified),
      adminName: verified?.adminName ?? storedAdminAuth?.adminName ?? 'Lead Instructor',
      accountRole: verified?.accountRole ?? null,
      canAccessAdmin: verified?.accountRole === 'admin',
      canTeach: verified?.accountRole === 'admin' || verified?.accountRole === 'teacher',
      canSwitchOwnerProfiles: Boolean(verified?.canSwitchOwnerProfiles),
    };
  };

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      serverless: isServerlessEnv(),
      websocketSupported: !isServerlessEnv(),
    });
  });

  app.get('/api/admin/status', (req, res) => {
    syncDiskStateIfServerless();
    const verified = verifyAdminTokenFromHeader(req.headers.authorization);
    res.json(buildAuthStatus(verified));
  });

  app.post('/api/admin/setup', (req, res) => {
    syncDiskStateIfServerless();
    const envCode = getEnvAdminPasscode();
    if (envCode || storedAdminAuth) {
      res.status(409).json({ error: 'Admin passcode is already configured.' });
      return;
    }
    const body = req.body ?? {};
    const passcode = String(body.passcode ?? '').trim();
    const adminName = String(body.adminName ?? 'Lead Instructor').trim().slice(0, 80);

    if (passcode.length < 8) {
      res.status(400).json({ error: 'Admin passcode must be at least 8 characters.' });
      return;
    }
    if (adminName.length < 2) {
      res.status(400).json({ error: 'Authorized admin name is required.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPasscodeScrypt(passcode, salt);
    const created: StoredAdminCredential = {
      adminName,
      salt,
      hash,
      claimedAt: new Date().toISOString(),
    };
    storedAdminAuth = created;
    try {
      persistAdminCredential(created);
    } catch {
      // Keep in-memory credential active even if disk write fails
    }

    const token = signSessionToken({
      sub: 'owner-admin',
      adminName: created.adminName,
      accountRole: 'admin',
      canSwitchOwnerProfiles: true,
    });
    const verified = verifySessionTokenRaw(token);
    res.status(201).json({
      token,
      adminName: created.adminName,
      status: buildAuthStatus(verified),
    });
  });

  app.post('/api/admin/login', (req, res) => {
    syncDiskStateIfServerless();
    const envCode = getEnvAdminPasscode();
    if (!envCode && !storedAdminAuth) {
      res.status(400).json({ error: 'Admin passcode has not been set up yet.' });
      return;
    }

    const body = req.body ?? {};
    const passcode = String(body.passcode ?? '').trim();
    if (!passcode) {
      res.status(400).json({ error: 'Enter the admin passcode.' });
      return;
    }

    let valid = false;
    if (envCode) {
      valid = safeEqualStrings(passcode, envCode);
    } else if (storedAdminAuth) {
      const derivedBuf = Buffer.from(hashPasscodeScrypt(passcode, storedAdminAuth.salt), 'hex');
      const storedBuf = Buffer.from(storedAdminAuth.hash, 'hex');
      valid =
        derivedBuf.length === storedBuf.length && crypto.timingSafeEqual(derivedBuf, storedBuf);
    }

    if (!valid) {
      res.status(401).json({ error: 'Unauthorized: invalid admin passcode.' });
      return;
    }

    const adminName = storedAdminAuth?.adminName ?? 'Lead Instructor';
    const token = signSessionToken({
      sub: 'owner-admin',
      adminName,
      accountRole: 'admin',
      canSwitchOwnerProfiles: true,
    });
    const verified = verifySessionTokenRaw(token);
    res.json({
      token,
      adminName,
      status: buildAuthStatus(verified),
    });
  });

  app.post('/api/auth/login', (req, res) => {
    syncDiskStateIfServerless();
    const body = req.body ?? {};
    const username = String(body.username ?? '').trim().toLowerCase();
    const passcode = String(body.passcode ?? '').trim();

    if (!username || !passcode) {
      res.status(400).json({ error: 'Enter both username and passcode.' });
      return;
    }

    const account = managedUsers.find((u) => u.username === username);
    if (!account) {
      res.status(401).json({ error: 'Invalid username or passcode.' });
      return;
    }

    const derivedBuf = Buffer.from(hashPasscodeScrypt(passcode, account.salt), 'hex');
    const storedBuf = Buffer.from(account.hash, 'hex');
    const valid =
      derivedBuf.length === storedBuf.length && crypto.timingSafeEqual(derivedBuf, storedBuf);
    if (!valid) {
      res.status(401).json({ error: 'Invalid username or passcode.' });
      return;
    }

    const token = signSessionToken({
      sub: 'managed-user',
      userId: account.id,
      adminName: account.name,
      accountRole: account.role,
      canSwitchOwnerProfiles: false,
    });
    const verified = verifySessionTokenRaw(token);
    res.json({
      token,
      user: toPublicUser(account),
      status: buildAuthStatus(verified),
    });
  });

  app.post('/api/auth/register', (req, res) => {
    syncDiskStateIfServerless();
    const body = req.body ?? {};
    const name = String(body.name ?? '').trim().slice(0, 80);
    const username = String(body.username ?? '').trim().toLowerCase();
    const role = (body.role === 'teacher' ? 'teacher' : 'student') as AccountRole;
    const grade = String(body.grade ?? 'Grade 10').trim().slice(0, 50);
    const currentHandled = String(body.currentHandled ?? 'General Studies').trim().slice(0, 80);
    const avatarUrl = sanitizeAvatarUrl(body.avatarUrl);
    const passcode = String(body.passcode ?? '').trim();

    if (name.length < 2) {
      res.status(400).json({ error: 'Display name must be at least 2 characters.' });
      return;
    }
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
      res.status(400).json({ error: 'Username must be 3-32 characters (letters, numbers, ., _, -).' });
      return;
    }
    if (passcode.length < 8) {
      res.status(400).json({ error: 'Passcode must be at least 8 characters.' });
      return;
    }
    if (managedUsers.some((u) => u.username === username)) {
      res.status(409).json({ error: 'An account with this username already exists.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPasscodeScrypt(passcode, salt);
    const created: ManagedUserRecord = {
      id: `usr-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      name,
      username,
      role,
      grade,
      currentHandled,
      avatarUrl,
      salt,
      hash,
      createdAt: formatServerTime(),
      createdBy: 'Self Registered',
    };

    managedUsers = [created, ...managedUsers];
    persistManagedUsers(managedUsers);
    broadcastGlobal({ type: 'contacts:updated', contacts: buildMergedContacts() });

    const token = signSessionToken({
      sub: 'managed-user',
      userId: created.id,
      adminName: created.name,
      accountRole: created.role,
      canSwitchOwnerProfiles: false,
    });
    const verified = verifySessionTokenRaw(token);
    res.status(201).json({
      token,
      user: toPublicUser(created),
      status: buildAuthStatus(verified),
    });
  });

  app.post('/api/admin/logout', (req, res) => {
    const verified = verifyAdminTokenFromHeader(req.headers.authorization);
    if (verified) {
      const now = Date.now();
      for (const [id, exp] of revokedTokenIds.entries()) {
        if (exp <= now) revokedTokenIds.delete(id);
      }
      revokedTokenIds.set(verified.jti, verified.exp);
    }
    res.json({ ok: true });
  });

  // Platform Options (Grades & Current Handled) API
  app.get('/api/options', (_req, res) => {
    res.json({
      grades: loadGrades(),
      handled: loadHandled(),
    });
  });

  app.post('/api/options/grades', requireAdmin, (req, res) => {
    const body = req.body ?? {};
    const grades = Array.isArray(body.grades) ? normalizeRegistrationOptions(body.grades) : [];
    if (grades.length === 0) {
      res.status(400).json({ error: 'At least one grade option is required.' });
      return;
    }
    persistGrades(grades);
    const savedGrades = loadGrades();
    const currentHandled = loadHandled();
    broadcastGlobal({ type: 'options:updated', grades: savedGrades, handled: currentHandled });
    res.json({ grades: savedGrades, handled: currentHandled });
  });

  app.post('/api/options/handled', requireAdmin, (req, res) => {
    const body = req.body ?? {};
    const handled = Array.isArray(body.handled) ? normalizeRegistrationOptions(body.handled) : [];
    if (handled.length === 0) {
      res.status(400).json({ error: 'At least one current handled option is required.' });
      return;
    }
    persistHandled(handled);
    const savedHandled = loadHandled();
    const currentGrades = loadGrades();
    broadcastGlobal({ type: 'options:updated', grades: currentGrades, handled: savedHandled });
    res.json({ grades: currentGrades, handled: savedHandled });
  });

  // Managed Accounts (Students, Teachers, Admins) CRUD - Admin Only
  app.get('/api/users', requireAdmin, (_req, res) => {
    syncDiskStateIfServerless();
    res.json({ users: managedUsers.map(toPublicUser) });
  });

  app.post('/api/users', requireAdmin, (req, res) => {
    syncDiskStateIfServerless();
    const caller = verifyAdminTokenFromHeader(req.headers.authorization);
    const body = req.body ?? {};
    const name = String(body.name ?? '').trim().slice(0, 80);
    const username = String(body.username ?? '').trim().toLowerCase();
    const role = String(body.role ?? 'student') as AccountRole;
    const grade = String(body.grade ?? 'Grade 10').trim().slice(0, 50);
    const currentHandled = String(body.currentHandled ?? 'General Studies').trim().slice(0, 80);
    const avatarUrl = sanitizeAvatarUrl(body.avatarUrl);
    const passcode = String(body.passcode ?? '').trim();

    if (name.length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
      res.status(400).json({ error: 'Username must be 3-32 characters (letters, numbers, ., _, -).' });
      return;
    }
    if (role !== 'student' && role !== 'teacher' && role !== 'admin') {
      res.status(400).json({ error: 'Role must be student, teacher, or admin.' });
      return;
    }
    if (passcode.length < 8) {
      res.status(400).json({ error: 'Account passcode must be at least 8 characters.' });
      return;
    }
    if (managedUsers.some((u) => u.username === username)) {
      res.status(409).json({ error: 'An account with this username already exists.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPasscodeScrypt(passcode, salt);
    const created: ManagedUserRecord = {
      id: `usr-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      name,
      username,
      role,
      grade,
      currentHandled,
      avatarUrl,
      salt,
      hash,
      createdAt: formatServerTime(),
      createdBy: caller?.adminName ?? 'Admin',
    };

    managedUsers = [created, ...managedUsers];
    persistManagedUsers(managedUsers);
    res.status(201).json({
      user: toPublicUser(created),
      users: managedUsers.map(toPublicUser),
    });
  });

  app.put('/api/users/:id', requireAdmin, (req, res) => {
    syncDiskStateIfServerless();
    const id = String(req.params.id ?? '').trim();
    const existing = managedUsers.find((u) => u.id === id);
    if (!existing) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }
    const body = req.body ?? {};
    const name = body.name !== undefined ? String(body.name).trim().slice(0, 80) : existing.name;
    const role: AccountRole =
      body.role === 'student' || body.role === 'teacher' || body.role === 'admin'
        ? body.role
        : existing.role;
    const grade = body.grade !== undefined ? String(body.grade).trim().slice(0, 50) : existing.grade;
    const currentHandled =
      body.currentHandled !== undefined ? String(body.currentHandled).trim().slice(0, 80) : existing.currentHandled;
    const avatarUrl =
      body.avatarUrl !== undefined
        ? body.avatarUrl === '' || body.avatarUrl === null
          ? undefined
          : sanitizeAvatarUrl(body.avatarUrl) ?? existing.avatarUrl
        : existing.avatarUrl;
    const newPasscode = body.passcode !== undefined ? String(body.passcode).trim() : '';

    if (name.length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }
    if (newPasscode && newPasscode.length < 8) {
      res.status(400).json({ error: 'New passcode must be at least 8 characters.' });
      return;
    }

    let salt = existing.salt;
    let hash = existing.hash;
    if (newPasscode) {
      salt = crypto.randomBytes(16).toString('hex');
      hash = hashPasscodeScrypt(newPasscode, salt);
    }

    const updated: ManagedUserRecord = {
      ...existing,
      name,
      role,
      grade,
      currentHandled,
      avatarUrl,
      salt,
      hash,
    };

    managedUsers = managedUsers.map((u) => (u.id === id ? updated : u));
    persistManagedUsers(managedUsers);
    res.json({
      user: toPublicUser(updated),
      users: managedUsers.map(toPublicUser),
    });
  });

  app.delete('/api/users/:id', requireAdmin, (req, res) => {
    syncDiskStateIfServerless();
    const id = String(req.params.id ?? '').trim();
    if (!managedUsers.some((u) => u.id === id)) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }
    managedUsers = managedUsers.filter((u) => u.id !== id);
    persistManagedUsers(managedUsers);
    res.json({ users: managedUsers.map(toPublicUser) });
  });

  app.delete('/api/users', requireAdmin, (_req, res) => {
    managedUsers = [];
    persistManagedUsers(managedUsers);
    res.json({ users: [] });
  });

  // User Self-Profile Update API (available to all users)
  app.post('/api/user/profile', (req, res) => {
    syncDiskStateIfServerless();
    const caller = verifyAdminTokenFromHeader(req.headers.authorization);
    const body = req.body ?? {};
    const name = body.name !== undefined ? String(body.name).trim().slice(0, 80) : undefined;
    const clearAvatar = body.avatarUrl === null || body.avatarUrl === '';
    const avatarUrl = clearAvatar ? undefined : sanitizeAvatarUrl(body.avatarUrl);
    const role = body.role === 'Teacher' ? 'Teacher' : body.role === 'Student' ? 'Student' : undefined;
    const grade = body.grade !== undefined ? String(body.grade).trim().slice(0, 50) : undefined;
    const currentHandled =
      body.currentHandled !== undefined ? String(body.currentHandled).trim().slice(0, 80) : undefined;

    if (name !== undefined && name.length < 2) {
      res.status(400).json({ error: 'Display name must be at least 2 characters.' });
      return;
    }

    if (caller?.userId) {
      const user = managedUsers.find((u) => u.id === caller.userId);
      if (user) {
        if (name && name.length >= 2) user.name = name;
        if (clearAvatar) {
          user.avatarUrl = undefined;
        } else if (avatarUrl !== undefined) {
          user.avatarUrl = avatarUrl;
        }
        if (grade !== undefined) user.grade = grade;
        if (currentHandled !== undefined) user.currentHandled = currentHandled;
        persistManagedUsers(managedUsers);
        upsertDirectoryContact({
          name: user.name,
          role: user.role === 'teacher' || user.role === 'admin' ? 'Teacher' : 'Student',
          grade: user.grade,
          currentHandled: user.currentHandled,
          avatarUrl: user.avatarUrl,
          clearAvatar,
        });
        const contacts = buildMergedContacts();
        broadcastGlobal({ type: 'contacts:updated', contacts });
        res.json({ ok: true, user: toPublicUser(user), contacts });
        return;
      }
    }

    if (name && name.length >= 2) {
      upsertDirectoryContact({
        name,
        role: role ?? 'Student',
        grade,
        currentHandled,
        avatarUrl,
        clearAvatar,
      });
    }
    const contacts = buildMergedContacts();
    broadcastGlobal({ type: 'contacts:updated', contacts });
    res.json({ ok: true, name, avatarUrl, grade, currentHandled, contacts });
  });

  // Directory Contacts API
  app.get('/api/contacts', (_req, res) => {
    syncDiskStateIfServerless();
    res.json({ contacts: buildMergedContacts() });
  });

  app.post('/api/contacts', (req, res) => {
    syncDiskStateIfServerless();
    const body = req.body ?? {};
    const name = String(body.name ?? '').trim().slice(0, 80);
    const role = body.role === 'Teacher' ? 'Teacher' : 'Student';
    const grade = String(body.grade ?? 'Member').trim().slice(0, 50);
    const currentHandled = String(body.currentHandled ?? 'General Studies').trim().slice(0, 80);
    const clearAvatar = body.avatarUrl === null || body.avatarUrl === '';
    const avatarUrl = clearAvatar ? undefined : sanitizeAvatarUrl(body.avatarUrl);

    if (name.length < 2) {
      res.status(400).json({ error: 'Name must be at least 2 characters.' });
      return;
    }

    const contact = upsertDirectoryContact({
      name,
      role,
      grade,
      currentHandled,
      avatarUrl,
      clearAvatar,
    });
    const contacts = buildMergedContacts();
    broadcastGlobal({ type: 'contacts:updated', contacts });
    res.status(201).json({ contact, contacts });
  });

  // Direct Messages API (Persistent & Real-Time)
  app.get('/api/direct-messages', (req, res) => {
    syncDiskStateIfServerless();
    const user1 = typeof req.query.user1 === 'string' ? req.query.user1.trim().toLowerCase() : '';
    const user2 = typeof req.query.user2 === 'string' ? req.query.user2.trim().toLowerCase() : '';

    if (user1 && user2) {
      const filtered = directMessages.filter(
        (m) =>
          (m.senderName.toLowerCase() === user1 && m.recipientName.toLowerCase() === user2) ||
          (m.senderName.toLowerCase() === user2 && m.recipientName.toLowerCase() === user1)
      );
      res.json({ messages: filtered });
      return;
    }
    if (user1) {
      const filtered = directMessages.filter(
        (m) =>
          m.senderName.toLowerCase() === user1 || m.recipientName.toLowerCase() === user1
      );
      res.json({ messages: filtered });
      return;
    }
    res.json({ messages: directMessages });
  });

  app.post('/api/direct-messages', (req, res) => {
    const body = req.body ?? {};
    const newMsg = appendDirectMessage({
      senderName: String(body.senderName ?? ''),
      senderRole: String(body.senderRole ?? 'Student'),
      senderAvatar: typeof body.senderAvatar === 'string' ? body.senderAvatar : undefined,
      recipientName: String(body.recipientName ?? ''),
      recipientAvatar: typeof body.recipientAvatar === 'string' ? body.recipientAvatar : undefined,
      text: String(body.text ?? ''),
    });
    if (!newMsg) {
      res.status(400).json({ error: 'Your name, recipient name, and message text are required.' });
      return;
    }
    res.status(201).json({ message: newMsg });
  });

  // Classes API
  app.get('/api/classes', (_req, res) => {
    syncDiskStateIfServerless();
    res.json({ classes: getClassesWithCounts() });
  });

  app.post('/api/classes', requireAdmin, (req, res) => {
    syncDiskStateIfServerless();
    const body = req.body ?? {};
    const title = String(body.title ?? '').trim();
    const instructor = String(body.instructor ?? '').trim();
    const subject = String(body.subject ?? 'Design') as ClassSubject;
    const scheduleLabel = String(body.scheduleLabel ?? '').trim();
    const durationMinutes = Number(body.durationMinutes ?? 60);
    const description = String(body.description ?? '').trim();
    const code = String(body.code ?? '').trim().toUpperCase();

    if (title.length < 3 || instructor.length < 2 || !scheduleLabel || description.length < 8) {
      res.status(400).json({ error: 'Invalid class details.' });
      return;
    }

    const allowedSubjects: ClassSubject[] = ['Design', 'Computer Science', 'Mathematics', 'Business'];
    const validSubject = allowedSubjects.includes(subject) ? subject : 'Design';
    const validDuration =
      Number.isFinite(durationMinutes) && durationMinutes >= 15 && durationMinutes <= 240
        ? durationMinutes
        : 60;

    const newSession: ClassSession = {
      id: String(body.id ?? `class-${Date.now()}`),
      code: code || `BH-${Math.random().toString(36).slice(2, 5).toUpperCase()}-${Math.floor(10 + Math.random() * 89)}`,
      title,
      instructor,
      subject: validSubject,
      scheduleLabel,
      durationMinutes: validDuration,
      enrolledCount: 1,
      status: 'upcoming',
      description,
    };

    if (!scheduledClasses.some((c) => c.id === newSession.id || c.code === newSession.code)) {
      scheduledClasses = [newSession, ...scheduledClasses];
      persistClasses(scheduledClasses);
      broadcastGlobal({ type: 'classes:updated', classes: getClassesWithCounts() });
    }

    res.status(201).json({ session: newSession });
  });

  app.put('/api/classes/:id', requireAdmin, (req, res) => {
    syncDiskStateIfServerless();
    const id = String(req.params.id ?? '').trim();
    const index = scheduledClasses.findIndex((c) => c.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'Class not found.' });
      return;
    }
    const existing = scheduledClasses[index];
    const body = req.body ?? {};
    const title = body.title !== undefined ? String(body.title).trim() : existing.title;
    const instructor =
      body.instructor !== undefined ? String(body.instructor).trim() : existing.instructor;
    const scheduleLabel =
      body.scheduleLabel !== undefined
        ? String(body.scheduleLabel).trim()
        : existing.scheduleLabel;
    const description =
      body.description !== undefined ? String(body.description).trim() : existing.description;
    const allowedSubjects: ClassSubject[] = ['Design', 'Computer Science', 'Mathematics', 'Business'];
    const subject = allowedSubjects.includes(body.subject) ? (body.subject as ClassSubject) : existing.subject;
    const durationNum = Number(body.durationMinutes ?? existing.durationMinutes);
    const durationMinutes =
      Number.isFinite(durationNum) && durationNum >= 15 && durationNum <= 240
        ? durationNum
        : existing.durationMinutes;
    const status: ClassStatus =
      body.status === 'live' || body.status === 'upcoming' ? body.status : existing.status;

    if (title.length < 3 || instructor.length < 2 || !scheduleLabel || description.length < 8) {
      res.status(400).json({ error: 'Invalid class details.' });
      return;
    }

    const updated: ClassSession = {
      ...existing,
      title,
      instructor,
      subject,
      scheduleLabel,
      durationMinutes,
      status,
      description,
    };

    scheduledClasses = scheduledClasses.map((c) => (c.id === id ? updated : c));
    persistClasses(scheduledClasses);
    broadcastGlobal({ type: 'classes:updated', classes: getClassesWithCounts() });
    res.json({ session: updated });
  });

  app.delete('/api/classes/:id', requireAdmin, (req, res) => {
    syncDiskStateIfServerless();
    const id = String(req.params.id ?? '').trim();
    const exists = scheduledClasses.some((c) => c.id === id);
    if (!exists) {
      res.status(404).json({ error: 'Class not found.' });
      return;
    }
    scheduledClasses = scheduledClasses.filter((c) => c.id !== id);
    persistClasses(scheduledClasses);
    broadcastGlobal({ type: 'classes:updated', classes: getClassesWithCounts() });
    res.json({ classes: getClassesWithCounts() });
  });

  app.delete('/api/classes', requireAdmin, (_req, res) => {
    scheduledClasses = [];
    persistClasses(scheduledClasses);
    broadcastGlobal({ type: 'classes:updated', classes: [] });
    res.json({ classes: [] });
  });

  app.get('/api/classes/:code', (req, res) => {
    syncDiskStateIfServerless();
    const code = String(req.params.code ?? '').trim().toUpperCase();
    const found = scheduledClasses.find((c) => c.code.toUpperCase() === code);
    if (found) {
      res.json({ session: found });
      return;
    }
    res.json({
      session: {
        id: `room-${code}`,
        code,
        title: `Live Classroom · ${code}`,
        instructor: 'Classroom Host',
        subject: 'Design',
        scheduleLabel: 'Live Now',
        durationMinutes: 60,
        enrolledCount: rooms.get(code)?.participants.size ?? 0,
        status: 'live',
        description: 'Live collaborative classroom session.',
      },
    });
  });

  // Announcements Admin CRUD API
  app.get('/api/announcements', (_req, res) => {
    syncDiskStateIfServerless();
    res.json({ announcements });
  });

  app.post('/api/announcements', requireAdmin, (req, res) => {
    syncDiskStateIfServerless();
    const body = req.body ?? {};
    const title = String(body.title ?? '').trim();
    const message = String(body.message ?? '').trim();
    const author = String(body.author ?? '').trim();
    const priority: AnnouncementPriority = body.priority === 'Important' ? 'Important' : 'Normal';
    const attachmentName =
      typeof body.attachmentName === 'string' && body.attachmentName.trim()
        ? body.attachmentName.trim().slice(0, 120)
        : undefined;
    const attachmentDataUrl =
      typeof body.attachmentDataUrl === 'string' && body.attachmentDataUrl.startsWith('data:')
        ? body.attachmentDataUrl
        : undefined;

    if (title.length < 3 || message.length < 6 || author.length < 2) {
      res.status(400).json({ error: 'Invalid announcement details.' });
      return;
    }

    const created: Announcement = {
      id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: title.slice(0, 140),
      message: message.slice(0, 1600),
      author: author.slice(0, 80),
      priority,
      attachmentName,
      attachmentDataUrl,
      createdAt: formatServerTime(),
    };

    announcements = [created, ...announcements];
    persistAnnouncements(announcements);
    broadcastGlobal({ type: 'announcements:updated', announcements });
    res.status(201).json({ announcement: created, announcements });
  });

  app.put('/api/announcements/:id', requireAdmin, (req, res) => {
    syncDiskStateIfServerless();
    const id = String(req.params.id ?? '').trim();
    const existing = announcements.find((a) => a.id === id);
    if (!existing) {
      res.status(404).json({ error: 'Announcement not found.' });
      return;
    }
    const body = req.body ?? {};
    const title = body.title !== undefined ? String(body.title).trim() : existing.title;
    const message = body.message !== undefined ? String(body.message).trim() : existing.message;
    const author = body.author !== undefined ? String(body.author).trim() : existing.author;
    const priority: AnnouncementPriority =
      body.priority === 'Important' || body.priority === 'Normal'
        ? body.priority
        : existing.priority;

    const removeAttachment = Boolean(body.removeAttachment);
    const attachmentName = removeAttachment
      ? undefined
      : typeof body.attachmentName === 'string' && body.attachmentName.trim()
      ? body.attachmentName.trim().slice(0, 120)
      : existing.attachmentName;
    const attachmentDataUrl = removeAttachment
      ? undefined
      : typeof body.attachmentDataUrl === 'string' && body.attachmentDataUrl.startsWith('data:')
      ? body.attachmentDataUrl
      : existing.attachmentDataUrl;

    if (title.length < 3 || message.length < 6 || author.length < 2) {
      res.status(400).json({ error: 'Invalid announcement details.' });
      return;
    }

    const updated: Announcement = {
      ...existing,
      title: title.slice(0, 140),
      message: message.slice(0, 1600),
      author: author.slice(0, 80),
      priority,
      attachmentName,
      attachmentDataUrl,
      updatedAt: formatServerTime(),
    };

    announcements = announcements.map((a) => (a.id === id ? updated : a));
    persistAnnouncements(announcements);
    broadcastGlobal({ type: 'announcements:updated', announcements });
    res.json({ announcement: updated, announcements });
  });

  app.delete('/api/announcements/:id', requireAdmin, (req, res) => {
    syncDiskStateIfServerless();
    const id = String(req.params.id ?? '').trim();
    if (!announcements.some((a) => a.id === id)) {
      res.status(404).json({ error: 'Announcement not found.' });
      return;
    }
    announcements = announcements.filter((a) => a.id !== id);
    persistAnnouncements(announcements);
    broadcastGlobal({ type: 'announcements:updated', announcements });
    res.json({ announcements });
  });

  app.delete('/api/announcements', requireAdmin, (_req, res) => {
    announcements = [];
    persistAnnouncements(announcements);
    broadcastGlobal({ type: 'announcements:updated', announcements: [] });
    res.json({ announcements: [] });
  });

  // HTTP Classroom Fallback Endpoints (for Serverless deployments without WebSocket upgrades)
  app.post('/api/rooms/:code/join', (req, res) => {
    syncDiskStateIfServerless();
    const roomCode = String(req.params.code ?? '').trim().toUpperCase().slice(0, 24);
    const body = req.body ?? {};
    const clientId = String(body.clientId ?? '').trim().slice(0, 80);
    const participant = body.participant as Partial<RoomParticipant> | undefined;

    if (!roomCode || !clientId || !participant) {
      res.status(400).json({ error: 'Room code, client ID, and participant info are required.' });
      return;
    }

    const tokenFromHeader = req.headers.authorization;
    const auth =
      verifyAdminTokenFromHeader(tokenFromHeader) ??
      verifySessionTokenRaw(typeof body.authToken === 'string' ? body.authToken : undefined);

    const room = getOrCreateRoom(roomCode);
    if (room.participants.size === 0) {
      room.startedAt = Date.now();
    }

    const canActAsTeacher = Boolean(
      auth && (auth.accountRole === 'admin' || auth.accountRole === 'teacher')
    );
    const assignedRole: ParticipantRole =
      canActAsTeacher && participant.role === 'Instructor' ? 'Instructor' : 'Student';

    const requestedName = String(participant.name ?? 'Participant').trim().slice(0, 60);
    const ownerTeacherName = storedAdminAuth?.adminName ?? 'Lead Instructor';
    const isSpoofingOwnerTeacher =
      !auth?.canSwitchOwnerProfiles &&
      requestedName.toUpperCase() === ownerTeacherName.toUpperCase();
    const assignedName = isSpoofingOwnerTeacher
      ? 'Student Guest'
      : requestedName || 'Participant';

    const cleanParticipant: RoomParticipant = {
      id: clientId,
      name: assignedName,
      role: assignedRole,
      isMuted: Boolean(participant.isMuted),
      isCameraOn: Boolean(participant.isCameraOn),
      isHandRaised: Boolean(participant.isHandRaised),
      isSpeaking: Boolean(participant.isSpeaking),
      isScreenSharing: false,
      voiceMode: 'off',
      avatarUrl: sanitizeAvatarUrl(participant.avatarUrl),
      initials: String(participant.initials ?? 'ST').slice(0, 3),
      accentHue: String(participant.accentHue ?? '#FFD426').slice(0, 24),
    };

    room.participants.set(clientId, cleanParticipant);
    persistRoomsIfServerless();

    broadcastRoom(
      room,
      {
        type: 'room:participant-joined',
        participant: cleanParticipant,
        participants: Array.from(room.participants.values()),
      },
      clientId
    );

    res.json({
      ...serializeRoomSnapshot(room),
      selfParticipant: cleanParticipant,
    });
  });

  app.get('/api/rooms/:code/state', (req, res) => {
    syncDiskStateIfServerless();
    const roomCode = String(req.params.code ?? '').trim().toUpperCase().slice(0, 24);
    if (!roomCode) {
      res.status(400).json({ error: 'Room code is required.' });
      return;
    }
    const room = getOrCreateRoom(roomCode);
    res.json(serializeRoomSnapshot(room));
  });

  app.post('/api/rooms/:code/action', (req, res) => {
    syncDiskStateIfServerless();
    const roomCode = String(req.params.code ?? '').trim().toUpperCase().slice(0, 24);
    const body = req.body ?? {};
    const clientId = String(body.clientId ?? '').trim().slice(0, 80);
    const action = (body.action ?? {}) as Record<string, unknown>;
    const type = String(action.type ?? '');

    if (!roomCode || !clientId || !type) {
      res.status(400).json({ error: 'Room code, client ID, and action type are required.' });
      return;
    }

    const room = getOrCreateRoom(roomCode);
    const me = room.participants.get(clientId);
    if (!me) {
      res.status(404).json({ error: 'Participant is not joined to this room.' });
      return;
    }

    const auth =
      verifyAdminTokenFromHeader(req.headers.authorization) ??
      verifySessionTokenRaw(typeof action.authToken === 'string' ? action.authToken : undefined);

    if (type === 'participant:update') {
      const patch = (action.patch ?? {}) as Partial<RoomParticipant>;
      room.participants.set(clientId, {
        ...me,
        isMuted: typeof patch.isMuted === 'boolean' ? patch.isMuted : me.isMuted,
        isCameraOn: typeof patch.isCameraOn === 'boolean' ? patch.isCameraOn : me.isCameraOn,
        isHandRaised: typeof patch.isHandRaised === 'boolean' ? patch.isHandRaised : me.isHandRaised,
        isSpeaking: typeof patch.isSpeaking === 'boolean' ? patch.isSpeaking : me.isSpeaking,
      });
      broadcastRoom(room, {
        type: 'room:participants',
        participants: Array.from(room.participants.values()),
      });
    } else if (type === 'participant:switch-role') {
      if (!auth?.canSwitchOwnerProfiles) {
        res.status(403).json({ error: 'Only the authorized owner can switch profiles.' });
        return;
      }
      const nextRole: ParticipantRole = action.role === 'Instructor' ? 'Instructor' : 'Student';
      const nextName =
        typeof action.name === 'string' && action.name.trim().length >= 2
          ? action.name.trim().slice(0, 60)
          : me.name;
      const nextInitials =
        typeof action.initials === 'string' && action.initials.trim().length >= 1
          ? action.initials.trim().slice(0, 3)
          : me.initials;
      if (nextRole !== 'Instructor' && room.screenSharerId === clientId) {
        room.screenSharerId = null;
        room.screenStreamId = null;
      }
      room.participants.set(clientId, {
        ...me,
        name: nextName,
        initials: nextInitials,
        role: nextRole,
        isScreenSharing: nextRole === 'Instructor' ? me.isScreenSharing : false,
        voiceMode: nextRole === 'Instructor' ? me.voiceMode ?? 'off' : 'off',
      });
      broadcastRoom(room, {
        type: 'room:participants',
        participants: Array.from(room.participants.values()),
      });
    } else if (type === 'participant:voice-mode') {
      if (me.role !== 'Instructor') {
        res.status(403).json({ error: 'Only instructors can adjust voice presets.' });
        return;
      }
      const allowedModes: VoicePresetId[] = ['off', 'soft-girl', 'bright-girl', 'sweet-high'];
      const requested = String(action.voiceMode ?? 'off') as VoicePresetId;
      const voiceMode: VoicePresetId = allowedModes.includes(requested) ? requested : 'off';
      room.participants.set(clientId, { ...me, voiceMode });
      broadcastRoom(room, {
        type: 'room:participants',
        participants: Array.from(room.participants.values()),
      });
    } else if (type === 'chat:send') {
      const rawText = String(action.text ?? '').trim();
      const msgId = String(action.id ?? `msg-${Date.now()}`).slice(0, 80);
      if (rawText && !room.messages.some((m) => m.id === msgId)) {
        const chatMsg: ChatMessage = {
          id: msgId,
          senderId: clientId,
          senderName: me.name,
          senderRole: me.role,
          text: rawText.slice(0, 800),
          timestamp: formatServerTime(),
        };
        room.messages.push(chatMsg);
        if (room.messages.length > 200) {
          room.messages = room.messages.slice(-200);
        }
        broadcastRoom(room, { type: 'chat:message', message: chatMsg });
      }
    } else if (type === 'poll:vote') {
      const optionId = String(action.optionId ?? '');
      if (room.poll && room.poll.options.some((o) => o.id === optionId)) {
        room.pollVotes.set(clientId, optionId);
        broadcastRoom(room, { type: 'poll:updated', poll: serializePoll(room) });
      }
    } else if (type === 'poll:create') {
      const question = String(action.question ?? '').trim().slice(0, 200);
      const rawOptions = Array.isArray(action.options) ? action.options : [];
      const cleanOptions: PollOption[] = rawOptions
        .slice(0, 6)
        .map((o, idx) => ({
          id: `opt-${idx + 1}`,
          label: String((o as { label?: string }).label ?? '').trim().slice(0, 80),
          votes: 0,
        }))
        .filter((o) => o.label.length > 0);
      if (question.length >= 4 && cleanOptions.length >= 2) {
        room.poll = {
          id: `poll-${Date.now()}`,
          question,
          options: cleanOptions,
        };
        room.pollVotes.clear();
        broadcastRoom(room, { type: 'poll:updated', poll: serializePoll(room) });
      }
    } else if (type === 'whiteboard:stroke') {
      const stroke = action.stroke as WhiteboardStroke | undefined;
      if (stroke && typeof stroke.id === 'string' && Array.isArray(stroke.points)) {
        if (!room.strokes.some((s) => s.id === stroke.id)) {
          const cleanStroke: WhiteboardStroke = {
            id: stroke.id.slice(0, 80),
            color: String(stroke.color ?? '#0B0F1A').slice(0, 24),
            width: Number.isFinite(stroke.width) ? Math.max(1, Math.min(24, stroke.width)) : 4,
            points: stroke.points.slice(0, 500).map((pt) => ({
              x: Number(pt.x) || 0,
              y: Number(pt.y) || 0,
            })),
          };
          room.strokes.push(cleanStroke);
          if (room.strokes.length > 500) {
            room.strokes = room.strokes.slice(-500);
          }
          broadcastRoom(room, { type: 'whiteboard:stroke', stroke: cleanStroke }, clientId);
        }
      }
    } else if (type === 'whiteboard:undo') {
      if (room.strokes.length > 0) {
        room.strokes.pop();
        broadcastRoom(room, { type: 'whiteboard:sync', strokes: room.strokes });
      }
    } else if (type === 'whiteboard:clear') {
      room.strokes = [];
      broadcastRoom(room, { type: 'whiteboard:sync', strokes: room.strokes });
    } else if (type === 'instructor:mute-all') {
      if (me.role !== 'Instructor') {
        res.status(403).json({ error: 'Only instructors can mute all students.' });
        return;
      }
      for (const [pid, p] of room.participants.entries()) {
        if (p.role === 'Student') {
          room.participants.set(pid, { ...p, isMuted: true, isSpeaking: false });
        }
      }
      broadcastRoom(room, {
        type: 'room:participants',
        participants: Array.from(room.participants.values()),
      });
    } else if (type === 'instructor:lower-hands') {
      if (me.role !== 'Instructor') {
        res.status(403).json({ error: 'Only instructors can lower hands.' });
        return;
      }
      for (const [pid, p] of room.participants.entries()) {
        room.participants.set(pid, { ...p, isHandRaised: false });
      }
      broadcastRoom(room, {
        type: 'room:participants',
        participants: Array.from(room.participants.values()),
      });
    }

    persistRoomsIfServerless();
    res.json(serializeRoomSnapshot(room));
  });

  app.post('/api/rooms/:code/leave', (req, res) => {
    syncDiskStateIfServerless();
    const roomCode = String(req.params.code ?? '').trim().toUpperCase().slice(0, 24);
    const clientId = String(req.body?.clientId ?? '').trim().slice(0, 80);
    if (roomCode && clientId) {
      const room = rooms.get(roomCode);
      if (room) {
        room.participants.delete(clientId);
        if (room.screenSharerId === clientId) {
          room.screenSharerId = null;
          room.screenStreamId = null;
        }
        persistRoomsIfServerless();
        broadcastRoom(room, {
          type: 'room:participant-left',
          participantId: clientId,
          participants: Array.from(room.participants.values()),
        });
      }
    }
    res.json({ ok: true });
  });

  // Ensure unmatched /api routes always return JSON (never HTML fallback pages)
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  // Structured JSON error handler for /api errors (e.g. malformed JSON or >4mb body)
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api')) {
      next(err);
      return;
    }
    const status =
      typeof (err as { status?: number })?.status === 'number'
        ? (err as { status: number }).status
        : typeof (err as { statusCode?: number })?.statusCode === 'number'
        ? (err as { statusCode: number }).statusCode
        : 500;
    const message =
      status === 413
        ? 'Uploaded file or request payload is too large. Try a smaller file.'
        : 'Server error while processing your request.';
    res.status(status).json({ error: message });
  });

  return {
    app,
    dataDir: DATA_DIR,
    rooms,
    getOrCreateRoom,
    verifySessionTokenRaw,
    getStoredAdminAuth: () => storedAdminAuth,
    buildMergedContacts,
    upsertDirectoryContact,
    appendDirectMessage,
    serializeRoomSnapshot,
  };
}

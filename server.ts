import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { normalizeRegistrationOptions, sanitizeAvatarUrl } from './src/utils/classroom.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type ClassSubject = 'Design' | 'Computer Science' | 'Mathematics' | 'Business';
type ClassStatus = 'live' | 'upcoming';
type ParticipantRole = 'Instructor' | 'Student';
type AnnouncementPriority = 'Normal' | 'Important';
type VoicePresetId = 'off' | 'soft-girl' | 'bright-girl' | 'sweet-high';

interface ClassSession {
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

interface Announcement {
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

interface RoomParticipant {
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

interface ChatMessage {
  id: string;
  senderId?: string;
  senderName: string;
  senderRole: ParticipantRole;
  text: string;
  timestamp: string;
}

interface PollOption {
  id: string;
  label: string;
  votes: number;
}

interface ClassPoll {
  id: string;
  question: string;
  options: PollOption[];
}

interface WhiteboardStroke {
  id: string;
  color: string;
  width: number;
  points: { x: number; y: number }[];
}

interface RoomState {
  code: string;
  startedAt: number;
  participants: Map<string, RoomParticipant>;
  sockets: Map<string, WebSocket>;
  messages: ChatMessage[];
  poll: ClassPoll | null;
  pollVotes: Map<string, string>; // participantId -> optionId
  strokes: WhiteboardStroke[];
  screenSharerId: string | null;
  screenStreamId: string | null;
}

const DEFAULT_CLASSES: ClassSession[] = [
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

type AccountRole = 'student' | 'teacher' | 'admin';

const DATA_DIR = process.env.BRIGHTHALL_DATA_DIR
  ? path.resolve(process.env.BRIGHTHALL_DATA_DIR)
  : path.resolve(__dirname, 'data');
const CLASSES_FILE = path.join(DATA_DIR, 'classes.json');
const ANNOUNCEMENTS_FILE = path.join(DATA_DIR, 'announcements.json');
const ADMIN_AUTH_FILE = path.join(DATA_DIR, 'admin-auth.json');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const GRADES_FILE = path.join(DATA_DIR, 'grades.json');
const HANDLED_FILE = path.join(DATA_DIR, 'handled.json');
const DIRECT_MESSAGES_FILE = path.join(DATA_DIR, 'direct-messages.json');
const CONTACTS_FILE = path.join(DATA_DIR, 'contacts.json');

const DEFAULT_GRADES = ['Grade 9', 'Grade 10', 'Grade 11', 'Grade 12', 'College Year 1', 'College Year 2'];
const DEFAULT_HANDLED = ['Mathematics', 'Computer Science', 'Science', 'Business', 'UI/UX Design', 'General Studies'];

interface StoredAdminCredential {
  adminName: string;
  salt: string;
  hash: string;
  claimedAt: string;
}

interface ManagedUserRecord {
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

interface ManagedUserPublic {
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

interface DirectMessageRecord {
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

interface CustomContactRecord {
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

interface VerifiedSessionToken {
  sub: 'owner-admin' | 'managed-user';
  userId?: string;
  adminName: string;
  accountRole: AccountRole;
  canSwitchOwnerProfiles: boolean;
  iat: number;
  exp: number;
  jti: string;
}

const SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const revokedTokenIds = new Map<string, number>();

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
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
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
    // Fallback to empty users list
  }
  return [];
}

function persistManagedUsers(list: ManagedUserRecord[]) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(USERS_FILE, JSON.stringify(list, null, 2), 'utf-8');
  } catch {
    // Ignore disk write errors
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
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(GRADES_FILE, JSON.stringify(list, null, 2), 'utf-8');
  } catch {}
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
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(HANDLED_FILE, JSON.stringify(list, null, 2), 'utf-8');
  } catch {}
}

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
    exp: now + 8 * 60 * 60 * 1000, // 8 hours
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
    // Fallback to default seed classes
  }
  return [...DEFAULT_CLASSES];
}

function persistClasses(classes: ClassSession[]) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(CLASSES_FILE, JSON.stringify(classes, null, 2), 'utf-8');
  } catch {
    // Ignore disk write errors in read-only environments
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
    // Fallback to empty announcements
  }
  return [];
}

function persistAnnouncements(list: Announcement[]) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(ANNOUNCEMENTS_FILE, JSON.stringify(list, null, 2), 'utf-8');
  } catch {
    // Ignore disk write errors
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
  } catch {}
  return [];
}

function persistDirectMessages(list: DirectMessageRecord[]) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DIRECT_MESSAGES_FILE, JSON.stringify(list, null, 2), 'utf-8');
  } catch {}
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
  } catch {}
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
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(CONTACTS_FILE, JSON.stringify(list, null, 2), 'utf-8');
  } catch {}
}

let scheduledClasses: ClassSession[] = loadClasses();
let announcements: Announcement[] = loadAnnouncements();
let storedAdminAuth: StoredAdminCredential | null = loadAdminCredential();
let managedUsers: ManagedUserRecord[] = loadManagedUsers();
let directMessages: DirectMessageRecord[] = loadDirectMessages();
let customContacts: CustomContactRecord[] = loadCustomContacts();
const rooms = new Map<string, RoomState>();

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

function broadcastToRoom(room: RoomState, event: Record<string, unknown>, excludeId?: string) {
  const payload = JSON.stringify(event);
  for (const [peerId, sock] of room.sockets.entries()) {
    if (excludeId && peerId === excludeId) continue;
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(payload);
    }
  }
}

function formatServerTime(): string {
  const date = new Date();
  const hours = date.getHours();
  const mins = String(date.getMinutes()).padStart(2, '0');
  const period = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${mins} ${period}`;
}

function serializePoll(room: RoomState): ClassPoll | null {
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

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  app.use(express.json({ limit: '4mb' }));

  const wsOnlineUsers = new Map<WebSocket, { name: string; avatarUrl?: string; role?: string }>();

  const getOnlineNameSet = () => {
    const set = new Set<string>();
    for (const info of wsOnlineUsers.values()) {
      if (info.name) set.add(info.name.toLowerCase());
    }
    return set;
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
        role: u.role === 'teacher' ? 'Teacher' : u.role === 'admin' ? 'Teacher' : 'Student',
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
  }) => {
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

  const broadcastGlobal = (event: Record<string, unknown>) => {
    const payload = JSON.stringify(event);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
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

  app.get('/api/admin/status', (req, res) => {
    const verified = verifyAdminTokenFromHeader(req.headers.authorization);
    res.json(buildAuthStatus(verified));
  });

  app.post('/api/admin/setup', (req, res) => {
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
    res.json({ users: managedUsers.map(toPublicUser) });
  });

  app.post('/api/users', requireAdmin, (req, res) => {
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
    res.json({ contacts: buildMergedContacts() });
  });

  app.post('/api/contacts', (req, res) => {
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
    const senderName = String(body.senderName ?? '').trim().slice(0, 80);
    const senderRole = String(body.senderRole ?? 'Student').slice(0, 20);
    const senderAvatar = sanitizeAvatarUrl(body.senderAvatar);
    const recipientName = String(body.recipientName ?? '').trim().slice(0, 80);
    const recipientAvatar = sanitizeAvatarUrl(body.recipientAvatar);
    const text = String(body.text ?? '').trim().slice(0, 2000);

    if (!senderName || senderName.length < 2 || !recipientName || !text) {
      res.status(400).json({ error: 'Your name, recipient name, and message text are required.' });
      return;
    }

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

    res.status(201).json({ message: newMsg });
  });

  app.get('/api/classes', (_req, res) => {
    res.json({ classes: getClassesWithCounts() });
  });

  app.post('/api/classes', requireAdmin, (req, res) => {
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
    res.json({ announcements });
  });

  app.post('/api/announcements', requireAdmin, (req, res) => {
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

  // WebSocket Room & WebRTC Signaling Server
  wss.on('connection', (ws) => {
    let currentRoom: RoomState | null = null;
    let currentClientId: string | null = null;
    let wsAuth: VerifiedSessionToken | null = null;

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type ?? '');

      if (type === 'presence:identify') {
        const name = String(msg.name ?? '').trim().slice(0, 80);
        if (name.length >= 2) {
          const avatarUrl = sanitizeAvatarUrl(msg.avatarUrl);
          const role = typeof msg.role === 'string' ? msg.role : 'Student';
          wsOnlineUsers.set(ws, { name, avatarUrl, role });
          broadcastGlobal({ type: 'contacts:updated', contacts: buildMergedContacts() });
        }
        return;
      }

      if (type === 'call:invite') {
        const callId = String(msg.callId ?? `call-${Date.now()}`).trim();
        const callerName = String(msg.callerName ?? '').trim().slice(0, 80);
        const callerAvatar = sanitizeAvatarUrl(msg.callerAvatar);
        const callerRole = String(msg.callerRole ?? 'Student').slice(0, 20);
        const calleeName = String(msg.calleeName ?? '').trim().slice(0, 80);
        const callType = msg.callType === 'video' ? 'video' : 'audio';
        if (!callerName || !calleeName) return;

        let delivered = 0;
        const targetLower = calleeName.toLowerCase();
        for (const [sock, info] of wsOnlineUsers.entries()) {
          if (sock !== ws && sock.readyState === WebSocket.OPEN && info.name.toLowerCase() === targetLower) {
            sock.send(
              JSON.stringify({
                type: 'call:incoming',
                callId,
                callerName,
                callerAvatar,
                callerRole,
                callType,
              })
            );
            delivered += 1;
          }
        }
        if (delivered > 0) {
          ws.send(JSON.stringify({ type: 'call:ringing', callId, calleeName }));
        } else {
          ws.send(
            JSON.stringify({
              type: 'call:peer-offline',
              callId,
              calleeName,
              message: `${calleeName} is currently offline. Send a direct message and they will see it when they connect.`,
            })
          );
        }
        return;
      }

      if (type === 'call:accept') {
        const callId = String(msg.callId ?? '').trim();
        const callerName = String(msg.callerName ?? '').trim();
        const calleeName = String(msg.calleeName ?? '').trim();
        const calleeAvatar = sanitizeAvatarUrl(msg.calleeAvatar);
        if (!callId || !callerName) return;
        const callerLower = callerName.toLowerCase();
        for (const [sock, info] of wsOnlineUsers.entries()) {
          if (sock.readyState === WebSocket.OPEN && info.name.toLowerCase() === callerLower) {
            sock.send(
              JSON.stringify({
                type: 'call:accepted',
                callId,
                calleeName,
                calleeAvatar,
              })
            );
          }
        }
        return;
      }

      if (type === 'call:decline') {
        const callId = String(msg.callId ?? '').trim();
        const callerName = String(msg.callerName ?? '').trim();
        const calleeName = String(msg.calleeName ?? '').trim();
        const reason = String(msg.reason ?? 'Call declined.').slice(0, 140);
        if (!callId || !callerName) return;
        const callerLower = callerName.toLowerCase();
        for (const [sock, info] of wsOnlineUsers.entries()) {
          if (sock.readyState === WebSocket.OPEN && info.name.toLowerCase() === callerLower) {
            sock.send(
              JSON.stringify({
                type: 'call:declined',
                callId,
                calleeName,
                reason,
              })
            );
          }
        }
        return;
      }

      if (type === 'call:end') {
        const callId = String(msg.callId ?? '').trim();
        const peerName = String(msg.peerName ?? '').trim();
        const senderName = String(msg.senderName ?? '').trim();
        if (!callId || !peerName) return;
        const peerLower = peerName.toLowerCase();
        for (const [sock, info] of wsOnlineUsers.entries()) {
          if (sock !== ws && sock.readyState === WebSocket.OPEN && info.name.toLowerCase() === peerLower) {
            sock.send(
              JSON.stringify({
                type: 'call:ended',
                callId,
                senderName,
              })
            );
          }
        }
        return;
      }

      if (type === 'call:signal') {
        const callId = String(msg.callId ?? '').trim();
        const toName = String(msg.toName ?? '').trim();
        const fromName = String(msg.fromName ?? '').trim();
        if (!callId || !toName || !fromName) return;
        const targetLower = toName.toLowerCase();
        for (const [sock, info] of wsOnlineUsers.entries()) {
          if (sock !== ws && sock.readyState === WebSocket.OPEN && info.name.toLowerCase() === targetLower) {
            sock.send(
              JSON.stringify({
                type: 'call:signal',
                callId,
                fromName,
                signalType: msg.signalType,
                payload: msg.payload,
              })
            );
          }
        }
        return;
      }

      if (type === 'dm:send') {
        const dmMsg = msg.message as Record<string, unknown> | undefined;
        if (!dmMsg) return;
        const senderName = String(dmMsg.senderName ?? '').trim().slice(0, 80);
        const senderRole = String(dmMsg.senderRole ?? 'Student').slice(0, 20);
        const senderAvatar = sanitizeAvatarUrl(dmMsg.senderAvatar);
        const recipientName = String(dmMsg.recipientName ?? '').trim().slice(0, 80);
        const recipientAvatar = sanitizeAvatarUrl(dmMsg.recipientAvatar);
        const text = String(dmMsg.text ?? '').trim().slice(0, 2000);

        if (!senderName || senderName.length < 2 || !recipientName || !text) return;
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
        return;
      }

      if (type === 'room:join') {
        const roomCode = String(msg.roomCode ?? '').trim().toUpperCase();
        const clientId = String(msg.clientId ?? '').trim();
        const participant = msg.participant as RoomParticipant | undefined;
        if (!roomCode || !clientId || !participant) return;

        const tokenStr = typeof msg.authToken === 'string' ? msg.authToken : undefined;
        wsAuth = verifySessionTokenRaw(tokenStr);

        currentRoom = getOrCreateRoom(roomCode);
        currentClientId = clientId;

        if (currentRoom.participants.size === 0) {
          currentRoom.startedAt = Date.now();
        }

        const canActAsTeacher = Boolean(
          wsAuth && (wsAuth.accountRole === 'admin' || wsAuth.accountRole === 'teacher')
        );
        const assignedRole: ParticipantRole =
          canActAsTeacher && participant.role === 'Instructor' ? 'Instructor' : 'Student';

        const requestedName = String(participant.name ?? 'Participant').trim().slice(0, 60);
        const ownerTeacherName = storedAdminAuth?.adminName ?? 'Lead Instructor';
        const isSpoofingOwnerTeacher =
          !wsAuth?.canSwitchOwnerProfiles &&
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
          accentHue: String(participant.accentHue ?? '#FFD426'),
        };

        currentRoom.participants.set(clientId, cleanParticipant);
        currentRoom.sockets.set(clientId, ws);

        // Send authoritative full state to joining client
        ws.send(
          JSON.stringify({
            type: 'room:sync',
            startedAt: currentRoom.startedAt,
            participants: Array.from(currentRoom.participants.values()),
            messages: currentRoom.messages,
            poll: serializePoll(currentRoom),
            strokes: currentRoom.strokes,
            screenSharerId: currentRoom.screenSharerId,
            screenStreamId: currentRoom.screenStreamId,
          })
        );

        // Notify existing peers so they can initiate WebRTC offers to the newcomer
        broadcastToRoom(
          currentRoom,
          {
            type: 'room:participant-joined',
            participant: cleanParticipant,
            participants: Array.from(currentRoom.participants.values()),
          },
          clientId
        );
        return;
      }

      if (!currentRoom || !currentClientId) return;

      if (type === 'participant:update') {
        const existing = currentRoom.participants.get(currentClientId);
        if (!existing) return;
        const patch = (msg.patch ?? {}) as Partial<RoomParticipant>;
        const updated: RoomParticipant = {
          ...existing,
          isMuted: typeof patch.isMuted === 'boolean' ? patch.isMuted : existing.isMuted,
          isCameraOn: typeof patch.isCameraOn === 'boolean' ? patch.isCameraOn : existing.isCameraOn,
          isHandRaised:
            typeof patch.isHandRaised === 'boolean' ? patch.isHandRaised : existing.isHandRaised,
          isSpeaking: typeof patch.isSpeaking === 'boolean' ? patch.isSpeaking : existing.isSpeaking,
        };
        currentRoom.participants.set(currentClientId, updated);
        broadcastToRoom(currentRoom, {
          type: 'room:participants',
          participants: Array.from(currentRoom.participants.values()),
        });
        return;
      }

      if (type === 'participant:switch-role') {
        const existing = currentRoom.participants.get(currentClientId);
        if (!existing) return;

        if (typeof msg.authToken === 'string') {
          wsAuth = verifySessionTokenRaw(msg.authToken);
        }
        if (!wsAuth?.canSwitchOwnerProfiles) {
          ws.send(
            JSON.stringify({
              type: 'room:error',
              error: 'Only the authorized owner can switch profiles.',
            })
          );
          return;
        }

        const nextRole: ParticipantRole = msg.role === 'Instructor' ? 'Instructor' : 'Student';
        const nextName =
          typeof msg.name === 'string' && msg.name.trim().length >= 2
            ? msg.name.trim().slice(0, 60)
            : existing.name;
        const nextInitials =
          typeof msg.initials === 'string' && msg.initials.trim().length >= 1
            ? msg.initials.trim().slice(0, 3)
            : existing.initials;
        let screenCleared = false;
        if (nextRole !== 'Instructor' && currentRoom.screenSharerId === currentClientId) {
          currentRoom.screenSharerId = null;
          currentRoom.screenStreamId = null;
          screenCleared = true;
        }
        const updated: RoomParticipant = {
          ...existing,
          name: nextName,
          initials: nextInitials,
          role: nextRole,
          isScreenSharing: nextRole === 'Instructor' ? existing.isScreenSharing : false,
          voiceMode: nextRole === 'Instructor' ? existing.voiceMode ?? 'off' : 'off',
        };
        currentRoom.participants.set(currentClientId, updated);
        if (screenCleared) {
          broadcastToRoom(currentRoom, {
            type: 'room:screen-state',
            screenSharerId: null,
            screenStreamId: null,
            participants: Array.from(currentRoom.participants.values()),
          });
        } else {
          broadcastToRoom(currentRoom, {
            type: 'room:participants',
            participants: Array.from(currentRoom.participants.values()),
          });
        }
        return;
      }

      if (type === 'participant:voice-mode') {
        const existing = currentRoom.participants.get(currentClientId);
        if (!existing || existing.role !== 'Instructor') return;
        const allowedModes: VoicePresetId[] = ['off', 'soft-girl', 'bright-girl', 'sweet-high'];
        const requested = String(msg.voiceMode ?? 'off') as VoicePresetId;
        const voiceMode: VoicePresetId = allowedModes.includes(requested) ? requested : 'off';
        currentRoom.participants.set(currentClientId, { ...existing, voiceMode });
        broadcastToRoom(currentRoom, {
          type: 'room:participants',
          participants: Array.from(currentRoom.participants.values()),
        });
        return;
      }

      if (type === 'screen:state') {
        const me = currentRoom.participants.get(currentClientId);
        if (!me) return;

        const isSharing = Boolean(msg.isSharing);
        const streamId = typeof msg.streamId === 'string' ? msg.streamId : null;

        currentRoom.screenSharerId = isSharing ? currentClientId : null;
        currentRoom.screenStreamId = isSharing ? streamId : null;

        for (const [pid, p] of currentRoom.participants.entries()) {
          currentRoom.participants.set(pid, {
            ...p,
            isScreenSharing: isSharing && pid === currentClientId,
          });
        }

        broadcastToRoom(currentRoom, {
          type: 'room:screen-state',
          screenSharerId: currentRoom.screenSharerId,
          screenStreamId: currentRoom.screenStreamId,
          participants: Array.from(currentRoom.participants.values()),
        });
        return;
      }

      if (type === 'chat:send') {
        const me = currentRoom.participants.get(currentClientId);
        if (!me) return;
        const rawText = String(msg.text ?? '').trim();
        const msgId = String(msg.id ?? `msg-${Date.now()}`);
        if (!rawText) return;
        if (currentRoom.messages.some((m) => m.id === msgId)) return;

        const chatMsg: ChatMessage = {
          id: msgId,
          senderId: currentClientId,
          senderName: me.name,
          senderRole: me.role,
          text: rawText.slice(0, 800),
          timestamp: formatServerTime(),
        };
        currentRoom.messages.push(chatMsg);
        if (currentRoom.messages.length > 200) {
          currentRoom.messages = currentRoom.messages.slice(-200);
        }

        broadcastToRoom(currentRoom, {
          type: 'chat:message',
          message: chatMsg,
        });
        return;
      }

      if (type === 'poll:vote') {
        const optionId = String(msg.optionId ?? '');
        if (!currentRoom.poll || !currentRoom.poll.options.some((o) => o.id === optionId)) return;
        currentRoom.pollVotes.set(currentClientId, optionId);
        broadcastToRoom(currentRoom, {
          type: 'poll:updated',
          poll: serializePoll(currentRoom),
        });
        return;
      }

      if (type === 'poll:create') {
        const question = String(msg.question ?? '').trim();
        const rawOptions = Array.isArray(msg.options) ? msg.options : [];
        const cleanOptions: PollOption[] = rawOptions
          .map((o, idx) => ({
            id: `opt-${idx + 1}`,
            label: String((o as { label?: string }).label ?? '').trim(),
            votes: 0,
          }))
          .filter((o) => o.label.length > 0);

        if (question.length < 4 || cleanOptions.length < 2) return;
        currentRoom.poll = {
          id: `poll-${Date.now()}`,
          question,
          options: cleanOptions,
        };
        currentRoom.pollVotes.clear();
        broadcastToRoom(currentRoom, {
          type: 'poll:updated',
          poll: serializePoll(currentRoom),
        });
        return;
      }

      if (type === 'whiteboard:stroke') {
        const stroke = msg.stroke as WhiteboardStroke | undefined;
        if (!stroke || !stroke.id || !Array.isArray(stroke.points)) return;
        if (currentRoom.strokes.some((s) => s.id === stroke.id)) return;
        currentRoom.strokes.push(stroke);
        broadcastToRoom(
          currentRoom,
          {
            type: 'whiteboard:stroke',
            stroke,
          },
          currentClientId
        );
        return;
      }

      if (type === 'whiteboard:undo') {
        if (currentRoom.strokes.length > 0) {
          currentRoom.strokes.pop();
          broadcastToRoom(currentRoom, {
            type: 'whiteboard:sync',
            strokes: currentRoom.strokes,
          });
        }
        return;
      }

      if (type === 'whiteboard:clear') {
        currentRoom.strokes = [];
        broadcastToRoom(currentRoom, {
          type: 'whiteboard:sync',
          strokes: currentRoom.strokes,
        });
        return;
      }

      if (type === 'reaction:send') {
        const me = currentRoom.participants.get(currentClientId);
        const emoji = String(msg.emoji ?? '').slice(0, 8);
        const id = String(msg.id ?? `react-${Date.now()}`);
        const leftPercent = Number(msg.leftPercent ?? 50);
        if (!me || !emoji) return;
        broadcastToRoom(currentRoom, {
          type: 'reaction:event',
          reaction: {
            id,
            emoji,
            senderName: me.name,
            leftPercent: Math.max(12, Math.min(85, leftPercent)),
          },
        });
        return;
      }

      if (type === 'instructor:mute-all') {
        const me = currentRoom.participants.get(currentClientId);
        if (!me || me.role !== 'Instructor') return;
        for (const [pid, p] of currentRoom.participants.entries()) {
          if (p.role === 'Student') {
            currentRoom.participants.set(pid, { ...p, isMuted: true, isSpeaking: false });
          }
        }
        broadcastToRoom(currentRoom, {
          type: 'room:participants',
          participants: Array.from(currentRoom.participants.values()),
        });
        broadcastToRoom(
          currentRoom,
          {
            type: 'instructor:muted-students',
          },
          currentClientId
        );
        return;
      }

      if (type === 'instructor:lower-hands') {
        const me = currentRoom.participants.get(currentClientId);
        if (!me || me.role !== 'Instructor') return;
        for (const [pid, p] of currentRoom.participants.entries()) {
          currentRoom.participants.set(pid, { ...p, isHandRaised: false });
        }
        broadcastToRoom(currentRoom, {
          type: 'room:participants',
          participants: Array.from(currentRoom.participants.values()),
        });
        return;
      }

      if (type === 'webrtc:signal') {
        const toId = String(msg.toId ?? '');
        const targetSocket = currentRoom.sockets.get(toId);
        if (targetSocket && targetSocket.readyState === WebSocket.OPEN) {
          targetSocket.send(
            JSON.stringify({
              type: 'webrtc:signal',
              fromId: currentClientId,
              signalType: msg.signalType,
              payload: msg.payload,
            })
          );
        }
      }
    });

    ws.on('close', () => {
      if (wsOnlineUsers.has(ws)) {
        wsOnlineUsers.delete(ws);
        broadcastGlobal({ type: 'contacts:updated', contacts: buildMergedContacts() });
      }
      if (!currentRoom || !currentClientId) return;
      currentRoom.participants.delete(currentClientId);
      currentRoom.sockets.delete(currentClientId);

      let screenChanged = false;
      if (currentRoom.screenSharerId === currentClientId) {
        currentRoom.screenSharerId = null;
        currentRoom.screenStreamId = null;
        screenChanged = true;
      }

      broadcastToRoom(currentRoom, {
        type: 'room:participant-left',
        participantId: currentClientId,
        participants: Array.from(currentRoom.participants.values()),
        ...(screenChanged ? { screenSharerId: null, screenStreamId: null } : {}),
      });
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`BrightHall server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start BrightHall server:', err);
  process.exit(1);
});

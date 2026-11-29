export type ClassSubject = 'All' | 'Design' | 'Computer Science' | 'Mathematics' | 'Business';

export type ClassStatus = 'live' | 'upcoming';

export interface ClassSession {
  id: string;
  code: string;
  title: string;
  instructor: string;
  subject: Exclude<ClassSubject, 'All'>;
  scheduleLabel: string;
  durationMinutes: number;
  enrolledCount: number;
  activeCount?: number;
  status: ClassStatus;
  description: string;
}

export type ParticipantRole = 'Instructor' | 'Student';

export type VoicePresetId = 'off' | 'soft-girl' | 'bright-girl' | 'sweet-high';

export interface Participant {
  id: string;
  name: string;
  role: ParticipantRole;
  isSelf?: boolean;
  isMuted: boolean;
  isCameraOn: boolean;
  isHandRaised: boolean;
  isSpeaking: boolean;
  isScreenSharing?: boolean;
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
  isSelf?: boolean;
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
  votedOptionId?: string | null;
  isClosed?: boolean;
}

export interface FloatingReaction {
  id: string;
  emoji: string;
  senderName: string;
  leftPercent: number;
}

export interface WhiteboardStroke {
  id: string;
  color: string;
  width: number;
  points: { x: number; y: number }[];
}

export type AnnouncementPriority = 'Normal' | 'Important';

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

export interface AnnouncementFormInput {
  title: string;
  message: string;
  author: string;
  priority: AnnouncementPriority;
  attachmentName?: string;
  attachmentDataUrl?: string;
}

export type StageLayout = 'gallery' | 'speaker' | 'whiteboard';

export type SidePanelTab = 'chat' | 'people' | 'poll';

export interface PreJoinSettings {
  displayName: string;
  role: ParticipantRole;
  grade?: string;
  currentHandled?: string;
  avatarUrl?: string;
  isCameraOn: boolean;
  isMuted: boolean;
}

export interface ScheduleFormInput {
  title: string;
  instructor: string;
  subject: Exclude<ClassSubject, 'All'>;
  scheduleLabel: string;
  durationMinutes: number;
  description: string;
}

export type AccountRole = 'student' | 'teacher' | 'admin';

export interface ManagedUser {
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

export interface ManagedUserFormInput {
  name: string;
  username: string;
  role: AccountRole;
  grade: string;
  currentHandled: string;
  avatarUrl?: string;
  passcode: string;
}

export interface AdminAuthStatus {
  bootstrapRequired: boolean;
  configured: boolean;
  authenticated: boolean;
  adminName: string;
  accountRole?: AccountRole | null;
  canAccessAdmin?: boolean;
  canTeach?: boolean;
  canSwitchOwnerProfiles?: boolean;
}

export interface DirectMessage {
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

export interface UserContact {
  id: string;
  name: string;
  username?: string;
  role: string;
  grade: string;
  currentHandled: string;
  avatarUrl?: string;
  online?: boolean;
}

export type CallType = 'audio' | 'video';

export type CallStatus = 'ringing' | 'connected';

export interface ActiveCallState {
  callId: string;
  peerName: string;
  peerAvatar?: string;
  peerRole?: string;
  type: CallType;
  status: CallStatus;
  direction: 'outgoing' | 'incoming';
}

export interface IncomingCallInvite {
  callId: string;
  callerName: string;
  callerAvatar?: string;
  callerRole?: string;
  type: CallType;
}

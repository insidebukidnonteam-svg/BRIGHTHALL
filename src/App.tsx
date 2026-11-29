/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { ActiveCallOverlay } from './components/ActiveCallOverlay';
import { AdminAuthModal, type AuthModalTab } from './components/AdminAuthModal';
import { AdminDashboard } from './components/AdminDashboard';
import { ClassLobby } from './components/ClassLobby';
import { LiveClassroom } from './components/LiveClassroom';
import { MessagesCallsModal } from './components/MessagesCallsModal';
import { PreJoinModal } from './components/PreJoinModal';
import { ProfileSetupModal } from './components/ProfileSetupModal';
import { ScheduleClassModal } from './components/ScheduleClassModal';
import { INITIAL_CLASSES } from './data/seedClasses';
import type {
  AccountRole,
  ActiveCallState,
  AdminAuthStatus,
  Announcement,
  AnnouncementFormInput,
  CallType,
  ClassSession,
  DirectMessage,
  IncomingCallInvite,
  ManagedUser,
  ManagedUserFormInput,
  ParticipantRole,
  PreJoinSettings,
  UserContact,
} from './types/classroom';
import {
  canActorSwitchOwnerProfiles,
  generateMeetingCode,
  getProfileForRole,
  parseRoomFromSearch,
  PROFILE_PRESETS,
  readApiJson,
  sanitizeAvatarUrl,
} from './utils/classroom';

type PostAuthTarget = 'admin' | 'schedule' | 'instant' | 'account' | 'unlock-switch' | null;

const DISPLAY_PROFILE_STORAGE_KEY = 'brighthall_display_profile';
const DEFAULT_GRADE_OPTIONS = ['Grade 9', 'Grade 10', 'Grade 11', 'Grade 12', 'College Year 1', 'College Year 2'];
const DEFAULT_HANDLED_OPTIONS = [
  'Mathematics',
  'Computer Science',
  'Science',
  'Business',
  'UI/UX Design',
  'General Studies',
];

interface SavedDisplayProfile {
  name?: string;
  avatarUrl?: string;
  grade?: string;
  currentHandled?: string;
}

function loadSavedDisplayProfile(): SavedDisplayProfile {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(DISPLAY_PROFILE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as SavedDisplayProfile;
    return {
      name: typeof parsed.name === 'string' && parsed.name.trim().length >= 2 ? parsed.name.trim() : undefined,
      avatarUrl: sanitizeAvatarUrl(parsed.avatarUrl),
      grade: typeof parsed.grade === 'string' && parsed.grade.trim() ? parsed.grade.trim() : undefined,
      currentHandled:
        typeof parsed.currentHandled === 'string' && parsed.currentHandled.trim()
          ? parsed.currentHandled.trim()
          : undefined,
    };
  } catch {
    return {};
  }
}

function saveDisplayProfileStorage(profile: SavedDisplayProfile) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DISPLAY_PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export default function App() {
  const [classes, setClasses] = useState<ClassSession[]>(INITIAL_CLASSES);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [contacts, setContacts] = useState<UserContact[]>([]);
  const [contactsLoaded, setContactsLoaded] = useState(false);
  const [directMessages, setDirectMessages] = useState<DirectMessage[]>([]);
  const [gradeOptions, setGradeOptions] = useState<string[]>(DEFAULT_GRADE_OPTIONS);
  const [handledOptions, setHandledOptions] = useState<string[]>(DEFAULT_HANDLED_OPTIONS);
  const [adminOpen, setAdminOpen] = useState(false);

  // Authorized session token held strictly in memory (never localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminAuthStatus, setAdminAuthStatus] = useState<AdminAuthStatus | null>(null);
  const [adminAuthModalOpen, setAdminAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<AuthModalTab>('owner');
  const [pendingPostAuthTarget, setPendingPostAuthTarget] = useState<PostAuthTarget>(null);
  const [adminAuthBusy, setAdminAuthBusy] = useState(false);
  const [adminAuthError, setAdminAuthError] = useState('');

  const [initialSavedProfile] = useState<SavedDisplayProfile>(() => loadSavedDisplayProfile());
  const [userName, setUserName] = useState<string>(
    () => initialSavedProfile.name ?? PROFILE_PRESETS.Student.name
  );
  const [userRole, setUserRole] = useState<ParticipantRole>('Student');
  const [userAvatarUrl, setUserAvatarUrl] = useState<string | undefined>(
    () => initialSavedProfile.avatarUrl
  );
  const [userGrade, setUserGrade] = useState<string>(() => initialSavedProfile.grade ?? 'Grade 10');
  const [userHandled, setUserHandled] = useState<string>(
    () => initialSavedProfile.currentHandled ?? 'General Studies'
  );

  // Messages, Profile Setup & 1-on-1 Calls state
  const [messagesModalOpen, setMessagesModalOpen] = useState(false);
  const [selectedContactName, setSelectedContactName] = useState<string | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCallInvite | null>(null);
  const [callDurationSeconds, setCallDurationSeconds] = useState(0);
  const [callNotice, setCallNotice] = useState<string | null>(null);
  const [callMuted, setCallMuted] = useState(false);
  const [callCameraOn, setCallCameraOn] = useState(true);
  const [callLocalStream, setCallLocalStream] = useState<MediaStream | null>(null);
  const [callRemoteStream, setCallRemoteStream] = useState<MediaStream | null>(null);
  const [websocketSupported, setWebsocketSupported] = useState(true);

  const globalWsRef = useRef<WebSocket | null>(null);
  const callPcRef = useRef<RTCPeerConnection | null>(null);
  const callIceQueueRef = useRef<RTCIceCandidateInit[]>([]);
  const callLocalStreamRef = useRef<MediaStream | null>(null);
  const activeCallRef = useRef<ActiveCallState | null>(null);
  const userNameRef = useRef<string>(userName);
  const userAvatarRef = useRef<string | undefined>(userAvatarUrl);
  const userRoleRef = useRef<ParticipantRole>(userRole);

  const [pendingSession, setPendingSession] = useState<ClassSession | null>(null);
  const [pendingDefaultRole, setPendingDefaultRole] = useState<ParticipantRole>('Student');
  const [pendingDefaultName, setPendingDefaultName] = useState<string>(userName);
  const [activeSession, setActiveSession] = useState<ClassSession | null>(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('autostart=1')) {
      return INITIAL_CLASSES[0];
    }
    return null;
  });
  const [preJoinSettings, setPreJoinSettings] = useState<PreJoinSettings>(() => ({
    displayName: userName,
    role: 'Student',
    avatarUrl: userAvatarUrl,
    isCameraOn: true,
    isMuted: false,
  }));
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);

  const canSwitchProfiles = canActorSwitchOwnerProfiles(adminAuthStatus);
  const canTeach = Boolean(adminAuthStatus?.canTeach);
  const canAccessAdmin = Boolean(adminAuthStatus?.canAccessAdmin);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  useEffect(() => {
    userNameRef.current = userName;
    userAvatarRef.current = userAvatarUrl;
    userRoleRef.current = userRole;
    if (globalWsRef.current?.readyState === WebSocket.OPEN && userName.trim().length >= 2) {
      globalWsRef.current.send(
        JSON.stringify({
          type: 'presence:identify',
          name: userName.trim(),
          avatarUrl: userAvatarUrl,
          role: userRole === 'Instructor' ? 'Teacher' : 'Student',
        })
      );
    }
  }, [userName, userAvatarUrl, userRole]);

  const cleanupCallResources = useCallback(() => {
    if (callLocalStreamRef.current) {
      callLocalStreamRef.current.getTracks().forEach((t) => t.stop());
      callLocalStreamRef.current = null;
    }
    setCallLocalStream(null);
    setCallRemoteStream(null);
    if (callPcRef.current) {
      try {
        callPcRef.current.close();
      } catch {
        // Ignore close errors
      }
      callPcRef.current = null;
    }
    callIceQueueRef.current = [];
  }, []);

  const acquireCallMedia = useCallback(async (type: CallType): Promise<MediaStream | null> => {
    if (!navigator.mediaDevices?.getUserMedia) return null;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: type === 'video',
      });
      callLocalStreamRef.current = stream;
      setCallLocalStream(stream);
      setCallMuted(false);
      setCallCameraOn(type === 'video');
      return stream;
    } catch {
      return null;
    }
  }, []);

  const createCallPeerConnection = useCallback(
    (callId: string, peerName: string, stream: MediaStream | null): RTCPeerConnection | null => {
      if (typeof RTCPeerConnection === 'undefined') return null;
      if (callPcRef.current) {
        try {
          callPcRef.current.close();
        } catch {
          // Ignore
        }
      }
      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });
      callPcRef.current = pc;

      if (stream) {
        for (const track of stream.getTracks()) {
          pc.addTrack(track, stream);
        }
      }

      pc.ontrack = (event) => {
        const remote = event.streams?.[0] ?? new MediaStream([event.track]);
        setCallRemoteStream(remote);
      };

      pc.onicecandidate = (event) => {
        if (event.candidate && globalWsRef.current?.readyState === WebSocket.OPEN) {
          globalWsRef.current.send(
            JSON.stringify({
              type: 'call:signal',
              callId,
              toName: peerName,
              fromName: userNameRef.current,
              signalType: 'ice-candidate',
              payload: event.candidate.toJSON ? event.candidate.toJSON() : event.candidate,
            })
          );
        }
      };

      return pc;
    },
    []
  );

  const handleSwitchProfile = useCallback(
    (nextRole: ParticipantRole) => {
      if (!canSwitchProfiles) return;
      const profile = getProfileForRole(nextRole);
      setUserRole(profile.role);
      setUserName(profile.name);
    },
    [canSwitchProfiles]
  );

  const refreshAdminStatus = useCallback(async (tokenOverride?: string | null) => {
    try {
      const token = tokenOverride ?? null;
      const res = await fetch('/api/admin/status', {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (res.ok) {
        const data = (await res.json()) as AdminAuthStatus;
        setAdminAuthStatus(data);
        return data;
      }
    } catch {
      // Ignore network errors
    }
    return null;
  }, []);

  const fetchManagedUsers = useCallback(async (token: string) => {
    try {
      const res = await fetch('/api/users', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { users?: ManagedUser[] };
        if (Array.isArray(data.users)) {
          setUsers(data.users);
        }
      }
    } catch {
      // Ignore network errors
    }
  }, []);

  // Call timer
  useEffect(() => {
    if (!activeCall || activeCall.status !== 'connected') {
      setCallDurationSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setCallDurationSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeCall]);

  // Fetch classes, announcements, auth status, contacts, options, and direct messages + subscribe to WS or HTTP polling fallback
  useEffect(() => {
    let active = true;
    let pollTimer: number | null = null;
    let openedOnce = false;

    const applySnapshotFromEndpoints = async () => {
      try {
        const [clsRes, annRes, cntRes, dmRes, optRes] = await Promise.all([
          fetch('/api/classes'),
          fetch('/api/announcements'),
          fetch('/api/contacts'),
          fetch('/api/direct-messages'),
          fetch('/api/options'),
        ]);
        if (clsRes.ok) {
          const clsData = (await clsRes.json()) as { classes?: ClassSession[] };
          if (active && Array.isArray(clsData.classes)) {
            setClasses(clsData.classes);
          }
        }
        if (annRes.ok) {
          const annData = (await annRes.json()) as { announcements?: Announcement[] };
          if (active && Array.isArray(annData.announcements)) {
            setAnnouncements(annData.announcements);
          }
        }
        if (cntRes.ok) {
          const cntData = (await cntRes.json()) as { contacts?: UserContact[] };
          if (active && Array.isArray(cntData.contacts)) {
            setContacts(cntData.contacts);
          }
        }
        if (active) setContactsLoaded(true);
        if (dmRes.ok) {
          const dmData = (await dmRes.json()) as { messages?: DirectMessage[] };
          if (active && Array.isArray(dmData.messages)) {
            setDirectMessages(dmData.messages);
          }
        }
        if (optRes.ok) {
          const optData = (await optRes.json()) as { grades?: string[]; handled?: string[] };
          if (active && Array.isArray(optData.grades) && optData.grades.length > 0) {
            setGradeOptions(optData.grades);
          }
          if (active && Array.isArray(optData.handled) && optData.handled.length > 0) {
            setHandledOptions(optData.handled);
          }
        }
      } catch {
        // Keep current state if offline
      }
    };

    const startHttpPollingFallback = () => {
      if (pollTimer !== null || !active) return;
      pollTimer = window.setInterval(() => {
        if (!active || document.visibilityState !== 'visible') return;
        void applySnapshotFromEndpoints();
      }, 5000);
    };

    const connectWebSocket = () => {
      if (!active) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      globalWsRef.current = ws;

      ws.onopen = () => {
        if (!active) return;
        openedOnce = true;
        setWebsocketSupported(true);
        if (userNameRef.current.trim().length >= 2) {
          ws.send(
            JSON.stringify({
              type: 'presence:identify',
              name: userNameRef.current.trim(),
              avatarUrl: userAvatarRef.current,
              role: userRoleRef.current === 'Instructor' ? 'Teacher' : 'Student',
            })
          );
        }
      };

      ws.onmessage = async (event) => {
        if (!active) return;
        try {
          const msg = JSON.parse(String(event.data)) as Record<string, unknown>;
          if (msg.type === 'announcements:updated' && Array.isArray(msg.announcements)) {
            setAnnouncements(msg.announcements as Announcement[]);
          } else if (msg.type === 'classes:updated' && Array.isArray(msg.classes)) {
            setClasses(msg.classes as ClassSession[]);
          } else if (msg.type === 'contacts:updated' && Array.isArray(msg.contacts)) {
            setContacts(msg.contacts as UserContact[]);
          } else if (msg.type === 'options:updated') {
            if (Array.isArray(msg.grades) && msg.grades.length > 0) {
              setGradeOptions(msg.grades as string[]);
            }
            if (Array.isArray(msg.handled) && msg.handled.length > 0) {
              setHandledOptions(msg.handled as string[]);
            }
          } else if (msg.type === 'dm:received' && msg.message) {
            const incoming = msg.message as DirectMessage;
            setDirectMessages((prev) =>
              prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
            );
          } else if (msg.type === 'call:peer-offline') {
            cleanupCallResources();
            setActiveCall(null);
            setCallNotice(
              typeof msg.message === 'string'
                ? msg.message
                : 'Recipient is currently offline.'
            );
          } else if (msg.type === 'call:incoming') {
            const callId = String(msg.callId ?? '');
            const callerName = String(msg.callerName ?? 'Unknown');
            const callerAvatar = sanitizeAvatarUrl(msg.callerAvatar);
            const callerRole = typeof msg.callerRole === 'string' ? msg.callerRole : 'Member';
            const callType: CallType = msg.callType === 'video' ? 'video' : 'audio';

            if (activeCallRef.current) {
              ws.send(
                JSON.stringify({
                  type: 'call:decline',
                  callId,
                  callerName,
                  calleeName: userNameRef.current,
                  reason: 'Busy on another call.',
                })
              );
              return;
            }
            setIncomingCall({
              callId,
              callerName,
              callerAvatar,
              callerRole,
              type: callType,
            });
          } else if (msg.type === 'call:accepted') {
            const current = activeCallRef.current;
            if (!current || current.callId !== msg.callId) return;
            const calleeAvatar = sanitizeAvatarUrl(msg.calleeAvatar) ?? current.peerAvatar;
            setActiveCall((prev) =>
              prev ? { ...prev, status: 'connected', peerAvatar: calleeAvatar } : null
            );
            try {
              const stream = callLocalStreamRef.current ?? (await acquireCallMedia(current.type));
              const pc = createCallPeerConnection(current.callId, current.peerName, stream);
              if (pc) {
                const offer = await pc.createOffer();
                await pc.setLocalDescription(offer);
                ws.send(
                  JSON.stringify({
                    type: 'call:signal',
                    callId: current.callId,
                    toName: current.peerName,
                    fromName: userNameRef.current,
                    signalType: 'offer',
                    payload: offer,
                  })
                );
              }
            } catch {
              // Keep connected call UI active even if media hardware is unavailable
            }
          } else if (msg.type === 'call:declined') {
            const current = activeCallRef.current;
            if (current && current.callId === msg.callId) {
              cleanupCallResources();
              setActiveCall(null);
              setCallNotice(
                typeof msg.reason === 'string'
                  ? `${msg.calleeName ?? current.peerName}: ${msg.reason}`
                  : 'Call was declined.'
              );
            }
          } else if (msg.type === 'call:ended') {
            const current = activeCallRef.current;
            if (current && current.callId === msg.callId) {
              cleanupCallResources();
              setActiveCall(null);
            }
            setIncomingCall((prev) => (prev?.callId === msg.callId ? null : prev));
          } else if (msg.type === 'call:signal') {
            const current = activeCallRef.current;
            if (!current || current.callId !== msg.callId) return;
            const signalType = String(msg.signalType ?? '');
            const fromName = String(msg.fromName ?? current.peerName);
            if (signalType === 'offer' && msg.payload) {
              const stream = callLocalStreamRef.current ?? (await acquireCallMedia(current.type));
              const pc = callPcRef.current ?? createCallPeerConnection(current.callId, fromName, stream);
              if (pc) {
                await pc.setRemoteDescription(new RTCSessionDescription(msg.payload as RTCSessionDescriptionInit));
                for (const queued of callIceQueueRef.current) {
                  await pc.addIceCandidate(new RTCIceCandidate(queued)).catch(() => {});
                }
                callIceQueueRef.current = [];
                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                ws.send(
                  JSON.stringify({
                    type: 'call:signal',
                    callId: current.callId,
                    toName: fromName,
                    fromName: userNameRef.current,
                    signalType: 'answer',
                    payload: answer,
                  })
                );
              }
            } else if (signalType === 'answer' && msg.payload) {
              const pc = callPcRef.current;
              if (pc) {
                await pc.setRemoteDescription(new RTCSessionDescription(msg.payload as RTCSessionDescriptionInit));
                for (const queued of callIceQueueRef.current) {
                  await pc.addIceCandidate(new RTCIceCandidate(queued)).catch(() => {});
                }
                callIceQueueRef.current = [];
              }
            } else if (signalType === 'ice-candidate' && msg.payload) {
              const pc = callPcRef.current;
              const candidate = msg.payload as RTCIceCandidateInit;
              if (pc && pc.remoteDescription) {
                await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
              } else {
                callIceQueueRef.current.push(candidate);
              }
            }
          }
        } catch {
          // Ignore malformed packets or transient signaling issues
        }
      };

      ws.onclose = () => {
        if (!active) return;
        globalWsRef.current = null;
        if (!openedOnce) {
          setWebsocketSupported(false);
          startHttpPollingFallback();
        }
      };
    };

    async function initAppDataAndRealtime() {
      let wsEnabled = true;
      try {
        const [healthRes, authRes] = await Promise.all([
          fetch('/api/health'),
          fetch('/api/admin/status'),
        ]);
        if (healthRes.ok) {
          const healthData = (await healthRes.json().catch(() => null)) as {
            websocketSupported?: boolean;
          } | null;
          if (healthData && healthData.websocketSupported === false) {
            wsEnabled = false;
          }
        }
        if (authRes.ok) {
          const authData = (await authRes.json().catch(() => null)) as AdminAuthStatus | null;
          if (active && authData) {
            setAdminAuthStatus(authData);
          }
        }
      } catch {
        // Keep defaults if offline
      }

      if (!active) return;
      setWebsocketSupported(wsEnabled);
      await applySnapshotFromEndpoints();

      if (!active) return;
      if (wsEnabled) {
        connectWebSocket();
      } else {
        startHttpPollingFallback();
      }
    }

    void initAppDataAndRealtime();

    return () => {
      active = false;
      if (pollTimer !== null) window.clearInterval(pollTimer);
      globalWsRef.current?.close();
      globalWsRef.current = null;
    };
  }, [acquireCallMedia, cleanupCallResources, createCallPeerConnection]);

  // Support direct invite link ?room=CODE
  useEffect(() => {
    const roomCode = parseRoomFromSearch(window.location.search);
    if (!roomCode || activeSession) return;

    let active = true;
    async function resolveInviteRoom(code: string) {
      try {
        const res = await fetch(`/api/classes/${encodeURIComponent(code)}`);
        if (res.ok) {
          const data = (await res.json()) as { session?: ClassSession };
          if (active && data.session) {
            setPendingDefaultRole(userRole);
            setPendingDefaultName(userName);
            setPendingSession(data.session);
            return;
          }
        }
      } catch {
        // Fallback below
      }
      if (active) {
        setPendingDefaultRole(userRole);
        setPendingDefaultName(userName);
        setPendingSession({
          id: `room-${code}`,
          code,
          title: `Live Classroom · ${code}`,
          instructor: PROFILE_PRESETS.Instructor.name,
          subject: 'Design',
          scheduleLabel: 'Live Now',
          durationMinutes: 60,
          enrolledCount: 1,
          status: 'live',
          description: 'Live collaborative classroom session.',
        });
      }
    }

    resolveInviteRoom(roomCode);
    return () => {
      active = false;
    };
  }, [activeSession, userName, userRole]);

  const launchInstantRoom = useCallback((hostName: string) => {
    const instantCode = generateMeetingCode('BH');
    setUserRole('Instructor');
    setUserName(hostName);
    const instantRoom: ClassSession = {
      id: `instant-${Date.now()}`,
      code: instantCode,
      title: 'Live Classroom Session',
      instructor: hostName,
      subject: 'Design',
      scheduleLabel: 'Live Now',
      durationMinutes: 60,
      enrolledCount: 1,
      status: 'live',
      description: 'Live collaborative video room with screen sharing, whiteboard, and class polls.',
    };
    setPendingDefaultRole('Instructor');
    setPendingDefaultName(hostName);
    setPendingSession(instantRoom);
  }, []);

  const openAdminGate = async (
    target: Exclude<PostAuthTarget, null> = 'admin',
    tab: AuthModalTab = 'owner'
  ) => {
    if (adminToken && adminAuthStatus) {
      if (target === 'admin' && adminAuthStatus.canAccessAdmin) {
        void fetchManagedUsers(adminToken);
        setAdminOpen(true);
        return;
      }
      if (target === 'schedule' && adminAuthStatus.canAccessAdmin) {
        setScheduleOpen(true);
        return;
      }
      if (target === 'instant' && adminAuthStatus.canTeach) {
        const hostName = adminAuthStatus.canSwitchOwnerProfiles
          ? PROFILE_PRESETS.Instructor.name
          : adminAuthStatus.adminName || userName;
        launchInstantRoom(hostName);
        return;
      }
    }

    setAdminAuthError('');
    setAuthModalTab(tab);
    setPendingPostAuthTarget(target);
    await refreshAdminStatus(null);
    setAdminAuthModalOpen(true);
  };

  const completePostAuth = async (
    token: string,
    status: AdminAuthStatus | undefined,
    resolvedName: string,
    resolvedRole: ParticipantRole
  ) => {
    setAdminToken(token);
    if (status) setAdminAuthStatus(status);
    setAdminAuthModalOpen(false);

    if (status?.canAccessAdmin) {
      void fetchManagedUsers(token);
    }

    const target = pendingPostAuthTarget;
    setPendingPostAuthTarget(null);

    if (target === 'unlock-switch') {
      return;
    }
    if (target === 'schedule') {
      if (status?.canAccessAdmin) {
        setScheduleOpen(true);
      } else {
        setAdminAuthError('Only authorized admins can schedule classes.');
        setAuthModalTab('owner');
        setPendingPostAuthTarget('schedule');
        setAdminAuthModalOpen(true);
      }
      return;
    }
    if (target === 'instant') {
      if (status?.canTeach) {
        launchInstantRoom(
          status.canSwitchOwnerProfiles ? PROFILE_PRESETS.Instructor.name : resolvedName
        );
      } else {
        setAdminAuthError('Teacher or Admin sign-in is required to host an instant room.');
        setAdminAuthModalOpen(true);
      }
      return;
    }
    if (target === 'account') {
      setUserName(resolvedName);
      setUserRole(resolvedRole);
      return;
    }
    if (status?.canAccessAdmin) {
      setAdminOpen(true);
    }
  };

  const handleSetupAdmin = async (adminName: string, passcode: string) => {
    setAdminAuthBusy(true);
    setAdminAuthError('');
    try {
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminName, passcode }),
      });
      const parsed = await readApiJson<{
        token?: string;
        status?: AdminAuthStatus;
        error?: string;
      }>(res, 'Could not configure admin access');
      if (!parsed.ok || !parsed.data?.token) {
        setAdminAuthError(parsed.error ?? 'Could not configure admin access.');
        await refreshAdminStatus(null);
        return;
      }
      await completePostAuth(
        parsed.data.token,
        parsed.data.status,
        PROFILE_PRESETS.Instructor.name,
        'Instructor'
      );
    } catch {
      setAdminAuthError('Network error while setting up admin access.');
    } finally {
      setAdminAuthBusy(false);
    }
  };

  const handleLoginAdmin = async (passcode: string) => {
    setAdminAuthBusy(true);
    setAdminAuthError('');
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const parsed = await readApiJson<{
        token?: string;
        status?: AdminAuthStatus;
        error?: string;
      }>(res, 'Could not verify admin passcode');
      if (!parsed.ok || !parsed.data?.token) {
        setAdminAuthError(parsed.error ?? 'Unauthorized: invalid admin passcode.');
        return;
      }
      await completePostAuth(
        parsed.data.token,
        parsed.data.status,
        PROFILE_PRESETS.Instructor.name,
        'Instructor'
      );
    } catch {
      setAdminAuthError('Network error while verifying admin passcode.');
    } finally {
      setAdminAuthBusy(false);
    }
  };

  const handleAccountLogin = async (username: string, passcode: string) => {
    setAdminAuthBusy(true);
    setAdminAuthError('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, passcode }),
      });
      const parsed = await readApiJson<{
        token?: string;
        status?: AdminAuthStatus;
        user?: ManagedUser;
        error?: string;
      }>(res, 'Could not sign in');
      if (!parsed.ok || !parsed.data?.token || !parsed.data?.user) {
        setAdminAuthError(parsed.error ?? 'Invalid username or passcode.');
        return;
      }
      const user = parsed.data.user;
      const nextRole: ParticipantRole =
        user.role === 'teacher' || user.role === 'admin' ? 'Instructor' : 'Student';
      const safeAvatar = sanitizeAvatarUrl(user.avatarUrl);
      setUserName(user.name);
      setUserRole(nextRole);
      setUserAvatarUrl(safeAvatar);
      if (user.grade) setUserGrade(user.grade);
      if (user.currentHandled) setUserHandled(user.currentHandled);
      saveDisplayProfileStorage({
        name: user.name,
        avatarUrl: safeAvatar,
        grade: user.grade,
        currentHandled: user.currentHandled,
      });
      if (pendingSession) {
        setPendingDefaultName(user.name);
        setPendingDefaultRole(nextRole);
      }
      await completePostAuth(parsed.data.token, parsed.data.status, user.name, nextRole);
    } catch {
      setAdminAuthError('Network error while signing in.');
    } finally {
      setAdminAuthBusy(false);
    }
  };

  const handleAccountRegister = async (params: {
    name: string;
    username: string;
    role: 'student' | 'teacher';
    grade: string;
    currentHandled: string;
    avatarUrl?: string;
    passcode: string;
  }) => {
    setAdminAuthBusy(true);
    setAdminAuthError('');
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const parsed = await readApiJson<{
        token?: string;
        status?: AdminAuthStatus;
        user?: ManagedUser;
        error?: string;
      }>(res, 'Registration failed');
      if (!parsed.ok || !parsed.data?.token || !parsed.data?.user) {
        setAdminAuthError(parsed.error ?? 'Registration failed.');
        return;
      }
      const user = parsed.data.user;
      const nextRole: ParticipantRole =
        user.role === 'teacher' ? 'Instructor' : 'Student';
      const safeAvatar = sanitizeAvatarUrl(user.avatarUrl);
      setUserName(user.name);
      setUserRole(nextRole);
      setUserAvatarUrl(safeAvatar);
      if (user.grade) setUserGrade(user.grade);
      if (user.currentHandled) setUserHandled(user.currentHandled);
      saveDisplayProfileStorage({
        name: user.name,
        avatarUrl: safeAvatar,
        grade: user.grade,
        currentHandled: user.currentHandled,
      });
      if (pendingSession) {
        setPendingDefaultName(user.name);
        setPendingDefaultRole(nextRole);
      }
      await completePostAuth(parsed.data.token, parsed.data.status, user.name, nextRole);
    } catch {
      setAdminAuthError('Network error while registering account.');
    } finally {
      setAdminAuthBusy(false);
    }
  };

  const handleLogoutAdmin = async () => {
    const token = adminToken;
    setAdminToken(null);
    setUsers([]);
    setAdminOpen(false);
    setScheduleOpen(false);
    setUserRole('Student');
    setUserName(PROFILE_PRESETS.Student.name);
    setUserAvatarUrl(undefined);
    saveDisplayProfileStorage({ name: PROFILE_PRESETS.Student.name });
    if (pendingSession) {
      setPendingDefaultRole('Student');
      setPendingDefaultName(PROFILE_PRESETS.Student.name);
    }
    if (token) {
      try {
        await fetch('/api/admin/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // Ignore network errors on logout
      }
    }
    await refreshAdminStatus(null);
  };

  const handleUnauthorizedResponse = async (target: 'admin' | 'schedule' = 'admin') => {
    setAdminToken(null);
    setUsers([]);
    setAdminOpen(false);
    setScheduleOpen(false);
    setPendingPostAuthTarget(target);
    setAuthModalTab('owner');
    setAdminAuthError('Authorized admin sign-in required.');
    await refreshAdminStatus(null);
    setAdminAuthModalOpen(true);
  };

  const handleJoinByCode = async (normalizedCode: string) => {
    const safeRole: ParticipantRole = canTeach ? userRole : 'Student';
    const existing = classes.find(
      (c) => c.code.toUpperCase() === normalizedCode.toUpperCase()
    );
    if (existing) {
      setPendingDefaultRole(safeRole);
      setPendingDefaultName(userName);
      setPendingSession(existing);
      return;
    }

    try {
      const res = await fetch(`/api/classes/${encodeURIComponent(normalizedCode)}`);
      if (res.ok) {
        const data = (await res.json()) as { session?: ClassSession };
        if (data.session) {
          setPendingDefaultRole(safeRole);
          setPendingDefaultName(userName);
          setPendingSession(data.session);
          return;
        }
      }
    } catch {
      // Fallback
    }

    setPendingDefaultRole(safeRole);
    setPendingDefaultName(userName);
    setPendingSession({
      id: `room-${Date.now()}`,
      code: normalizedCode,
      title: `Live Classroom · ${normalizedCode}`,
      instructor: PROFILE_PRESETS.Instructor.name,
      subject: 'Design',
      scheduleLabel: 'Live Now',
      durationMinutes: 60,
      enrolledCount: 1,
      status: 'live',
      description: 'Live collaborative online classroom.',
    });
  };

  const handleStartInstantClass = () => {
    if (!canTeach) {
      void openAdminGate('instant', 'owner');
      return;
    }
    const hostName = canSwitchProfiles
      ? PROFILE_PRESETS.Instructor.name
      : adminAuthStatus?.adminName || userName;
    launchInstantRoom(hostName);
  };

  const handleCreateClass = async (newSession: ClassSession) => {
    const res = await fetch('/api/classes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
      },
      body: JSON.stringify(newSession),
    });
    if (res.status === 401 || res.status === 403) {
      await handleUnauthorizedResponse(adminOpen ? 'admin' : 'schedule');
      throw new Error('Authorized admin sign-in required.');
    }
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error ?? 'Failed to create class.');
    }
    const data = (await res.json()) as { session?: ClassSession };
    const created = data.session ?? newSession;
    setClasses((prev) => [created, ...prev.filter((c) => c.id !== created.id)]);
    setScheduleOpen(false);
  };

  const handleUpdateClass = async (id: string, patch: Partial<ClassSession>) => {
    const res = await fetch(`/api/classes/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
      },
      body: JSON.stringify(patch),
    });
    if (res.status === 401 || res.status === 403) {
      await handleUnauthorizedResponse('admin');
      throw new Error('Authorized admin sign-in required.');
    }
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error ?? 'Failed to update class.');
    }
    const data = (await res.json()) as { session?: ClassSession };
    if (data.session) {
      setClasses((prev) => prev.map((c) => (c.id === id ? data.session! : c)));
    }
  };

  const handleDeleteClass = async (id: string) => {
    const res = await fetch(`/api/classes/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : undefined,
    });
    if (res.status === 401 || res.status === 403) {
      await handleUnauthorizedResponse('admin');
      throw new Error('Authorized admin sign-in required.');
    }
    if (!res.ok) return;
    setClasses((prev) => prev.filter((c) => c.id !== id));
  };

  const handleDeleteAllClasses = async () => {
    const res = await fetch('/api/classes', {
      method: 'DELETE',
      headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : undefined,
    });
    if (res.status === 401 || res.status === 403) {
      await handleUnauthorizedResponse('admin');
      throw new Error('Authorized admin sign-in required.');
    }
    if (!res.ok) return;
    setClasses([]);
  };

  const handleCreateAnnouncement = async (input: AnnouncementFormInput) => {
    const res = await fetch('/api/announcements', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
      },
      body: JSON.stringify(input),
    });
    if (res.status === 401 || res.status === 403) {
      await handleUnauthorizedResponse('admin');
      throw new Error('Authorized admin sign-in required.');
    }
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error ?? 'Failed to publish announcement.');
    }
    const data = (await res.json()) as { announcements?: Announcement[] };
    if (Array.isArray(data.announcements)) {
      setAnnouncements(data.announcements);
    }
  };

  const handleUpdateAnnouncement = async (
    id: string,
    input: AnnouncementFormInput & { removeAttachment?: boolean }
  ) => {
    const res = await fetch(`/api/announcements/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
      },
      body: JSON.stringify(input),
    });
    if (res.status === 401 || res.status === 403) {
      await handleUnauthorizedResponse('admin');
      throw new Error('Authorized admin sign-in required.');
    }
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error ?? 'Failed to update announcement.');
    }
    const data = (await res.json()) as { announcements?: Announcement[] };
    if (Array.isArray(data.announcements)) {
      setAnnouncements(data.announcements);
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    const res = await fetch(`/api/announcements/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : undefined,
    });
    if (res.status === 401 || res.status === 403) {
      await handleUnauthorizedResponse('admin');
      throw new Error('Authorized admin sign-in required.');
    }
    if (!res.ok) return;
    const data = (await res.json()) as { announcements?: Announcement[] };
    if (Array.isArray(data.announcements)) {
      setAnnouncements(data.announcements);
    } else {
      setAnnouncements((prev) => prev.filter((a) => a.id !== id));
    }
  };

  const handleDeleteAllAnnouncements = async () => {
    const res = await fetch('/api/announcements', {
      method: 'DELETE',
      headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : undefined,
    });
    if (res.status === 401 || res.status === 403) {
      await handleUnauthorizedResponse('admin');
      throw new Error('Authorized admin sign-in required.');
    }
    if (!res.ok) return;
    setAnnouncements([]);
  };

  const handleCreateUser = async (input: ManagedUserFormInput) => {
    const res = await fetch('/api/users', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
      },
      body: JSON.stringify(input),
    });
    if (res.status === 401 || res.status === 403) {
      await handleUnauthorizedResponse('admin');
      throw new Error('Authorized admin sign-in required.');
    }
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error ?? 'Failed to create account.');
    }
    const data = (await res.json()) as { users?: ManagedUser[] };
    if (Array.isArray(data.users)) {
      setUsers(data.users);
    }
  };

  const handleUpdateUser = async (
    id: string,
    patch: {
      name?: string;
      role?: AccountRole;
      grade?: string;
      currentHandled?: string;
      avatarUrl?: string;
      passcode?: string;
    }
  ) => {
    const res = await fetch(`/api/users/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
      },
      body: JSON.stringify(patch),
    });
    if (res.status === 401 || res.status === 403) {
      await handleUnauthorizedResponse('admin');
      throw new Error('Authorized admin sign-in required.');
    }
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error ?? 'Failed to update account.');
    }
    const data = (await res.json()) as { users?: ManagedUser[] };
    if (Array.isArray(data.users)) {
      setUsers(data.users);
    }
  };

  const handleDeleteUser = async (id: string) => {
    const res = await fetch(`/api/users/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : undefined,
    });
    if (res.status === 401 || res.status === 403) {
      await handleUnauthorizedResponse('admin');
      throw new Error('Authorized admin sign-in required.');
    }
    if (!res.ok) return;
    const data = (await res.json()) as { users?: ManagedUser[] };
    if (Array.isArray(data.users)) {
      setUsers(data.users);
    } else {
      setUsers((prev) => prev.filter((u) => u.id !== id));
    }
  };

  const handleDeleteAllUsers = async () => {
    const res = await fetch('/api/users', {
      method: 'DELETE',
      headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : undefined,
    });
    if (res.status === 401 || res.status === 403) {
      await handleUnauthorizedResponse('admin');
      throw new Error('Authorized admin sign-in required.');
    }
    if (!res.ok) return;
    setUsers([]);
  };

  const handleSaveGradeOptions = async (nextGrades: string[]): Promise<string[]> => {
    const res = await fetch('/api/options/grades', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
      },
      body: JSON.stringify({ grades: nextGrades }),
    });
    if (res.status === 401 || res.status === 403) {
      await handleUnauthorizedResponse('admin');
      throw new Error('Authorized admin sign-in required.');
    }
    const data = (await res.json().catch(() => ({}))) as {
      grades?: string[];
      handled?: string[];
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error ?? 'Failed to update grade levels.');
    }
    if (Array.isArray(data.grades) && data.grades.length > 0) {
      setGradeOptions(data.grades);
      return data.grades;
    }
    return nextGrades;
  };

  const handleSaveHandledOptions = async (nextHandled: string[]): Promise<string[]> => {
    const res = await fetch('/api/options/handled', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
      },
      body: JSON.stringify({ handled: nextHandled }),
    });
    if (res.status === 401 || res.status === 403) {
      await handleUnauthorizedResponse('admin');
      throw new Error('Authorized admin sign-in required.');
    }
    const data = (await res.json().catch(() => ({}))) as {
      grades?: string[];
      handled?: string[];
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error ?? 'Failed to update subject options.');
    }
    if (Array.isArray(data.handled) && data.handled.length > 0) {
      setHandledOptions(data.handled);
      return data.handled;
    }
    return nextHandled;
  };

  const handleSaveUserProfile = async (profile: {
    name: string;
    avatarUrl?: string;
    clearAvatar?: boolean;
    grade?: string;
    currentHandled?: string;
  }) => {
    const safeAvatar = profile.clearAvatar ? undefined : sanitizeAvatarUrl(profile.avatarUrl);
    const nextGrade = profile.grade ?? userGrade;
    const nextHandled = profile.currentHandled ?? userHandled;

    const res = await fetch('/api/user/profile', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
      },
      body: JSON.stringify({
        name: profile.name,
        avatarUrl: profile.clearAvatar ? '' : safeAvatar,
        role: userRole === 'Instructor' ? 'Teacher' : 'Student',
        grade: nextGrade,
        currentHandled: nextHandled,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      contacts?: UserContact[];
    };
    if (!res.ok) {
      throw new Error(data.error ?? 'Failed to save profile.');
    }

    setUserName(profile.name);
    setUserAvatarUrl(safeAvatar);
    setUserGrade(nextGrade);
    setUserHandled(nextHandled);
    saveDisplayProfileStorage({
      name: profile.name,
      avatarUrl: safeAvatar,
      grade: nextGrade,
      currentHandled: nextHandled,
    });
    if (Array.isArray(data.contacts)) {
      setContacts(data.contacts);
    }
  };

  const handleAddContact = async (input: {
    name: string;
    role: 'Student' | 'Teacher';
    grade?: string;
    currentHandled?: string;
  }): Promise<UserContact | null> => {
    const res = await fetch('/api/contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = (await res.json().catch(() => ({}))) as {
      contact?: UserContact;
      contacts?: UserContact[];
    };
    if (!res.ok) return null;
    if (Array.isArray(data.contacts)) {
      setContacts(data.contacts);
    }
    return data.contact ?? null;
  };

  const handleSendDirectMessage = async (recipient: UserContact, text: string) => {
    const res = await fetch('/api/direct-messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        senderName: userName,
        senderRole: userRole === 'Instructor' ? 'Teacher' : 'Student',
        senderAvatar: userAvatarUrl,
        recipientName: recipient.name,
        recipientAvatar: recipient.avatarUrl,
        text,
      }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { message?: DirectMessage };
    if (data.message) {
      const saved = data.message;
      setDirectMessages((prev) => (prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]));
    }
  };

  const handleStartDirectCall = async (recipient: UserContact, type: CallType) => {
    setCallNotice(null);
    const ws = globalWsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setCallNotice(
        websocketSupported
          ? 'Connecting to live server — please try again in a moment.'
          : 'Live 1-on-1 audio/video calls require a persistent WebSocket host. Direct messaging is active right now.'
      );
      return;
    }

    const callId = `call-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    await acquireCallMedia(type);
    setActiveCall({
      callId,
      peerName: recipient.name,
      peerAvatar: recipient.avatarUrl,
      peerRole: recipient.role,
      type,
      status: 'ringing',
      direction: 'outgoing',
    });

    ws.send(
      JSON.stringify({
        type: 'call:invite',
        callId,
        callerName: userName,
        callerAvatar: userAvatarUrl,
        callerRole: userRole === 'Instructor' ? 'Teacher' : 'Student',
        calleeName: recipient.name,
        callType: type,
      })
    );
  };

  const handleAcceptIncomingCall = async () => {
    const invite = incomingCall;
    if (!invite) return;
    const ws = globalWsRef.current;
    await acquireCallMedia(invite.type);
    setIncomingCall(null);
    setActiveCall({
      callId: invite.callId,
      peerName: invite.callerName,
      peerAvatar: invite.callerAvatar,
      peerRole: invite.callerRole,
      type: invite.type,
      status: 'connected',
      direction: 'incoming',
    });

    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'call:accept',
          callId: invite.callId,
          callerName: invite.callerName,
          calleeName: userName,
          calleeAvatar: userAvatarUrl,
        })
      );
    }
  };

  const handleDeclineIncomingCall = () => {
    const invite = incomingCall;
    if (!invite) return;
    setIncomingCall(null);
    if (globalWsRef.current?.readyState === WebSocket.OPEN) {
      globalWsRef.current.send(
        JSON.stringify({
          type: 'call:decline',
          callId: invite.callId,
          callerName: invite.callerName,
          calleeName: userName,
          reason: 'Call declined.',
        })
      );
    }
  };

  const handleEndDirectCall = () => {
    const current = activeCall;
    if (current && globalWsRef.current?.readyState === WebSocket.OPEN) {
      globalWsRef.current.send(
        JSON.stringify({
          type: 'call:end',
          callId: current.callId,
          peerName: current.peerName,
          senderName: userName,
        })
      );
    }
    cleanupCallResources();
    setActiveCall(null);
  };

  const handleToggleCallMute = () => {
    setCallMuted((prev) => {
      const next = !prev;
      if (callLocalStreamRef.current) {
        callLocalStreamRef.current.getAudioTracks().forEach((t) => {
          t.enabled = !next;
        });
      }
      return next;
    });
  };

  const handleToggleCallCamera = () => {
    setCallCameraOn((prev) => {
      const next = !prev;
      if (callLocalStreamRef.current) {
        callLocalStreamRef.current.getVideoTracks().forEach((t) => {
          t.enabled = next;
        });
      }
      return next;
    });
  };

  const handleEnterClassroom = (settings: PreJoinSettings, stream: MediaStream | null) => {
    if (!pendingSession) return;
    const safeRole: ParticipantRole = canTeach ? settings.role : 'Student';
    const safeAvatar = sanitizeAvatarUrl(settings.avatarUrl);
    const normalizedSettings: PreJoinSettings = {
      ...settings,
      role: safeRole,
      avatarUrl: safeAvatar,
    };
    setUserName(normalizedSettings.displayName);
    setUserRole(normalizedSettings.role);
    if (safeAvatar !== undefined) setUserAvatarUrl(safeAvatar);
    if (normalizedSettings.grade) setUserGrade(normalizedSettings.grade);
    if (normalizedSettings.currentHandled) setUserHandled(normalizedSettings.currentHandled);
    saveDisplayProfileStorage({
      name: normalizedSettings.displayName,
      avatarUrl: safeAvatar ?? userAvatarUrl,
      grade: normalizedSettings.grade ?? userGrade,
      currentHandled: normalizedSettings.currentHandled ?? userHandled,
    });
    fetch('/api/user/profile', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
      },
      body: JSON.stringify({
        name: normalizedSettings.displayName,
        avatarUrl: safeAvatar ?? userAvatarUrl,
        role: safeRole === 'Instructor' ? 'Teacher' : 'Student',
        grade: normalizedSettings.grade ?? userGrade,
        currentHandled: normalizedSettings.currentHandled ?? userHandled,
      }),
    }).catch(() => {});

    setPreJoinSettings(normalizedSettings);
    setLocalStream(stream);
    setActiveSession(pendingSession);
    setPendingSession(null);
    setAdminOpen(false);

    try {
      const url = new URL(window.location.href);
      url.searchParams.set('room', pendingSession.code);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore history errors
    }
  };

  const handleLeaveClassroom = () => {
    if (localStream) {
      localStream.getTracks().forEach((track) => track.stop());
    }
    setLocalStream(null);
    setActiveSession(null);

    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('room');
      url.searchParams.delete('autostart');
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore history errors
    }

    fetch('/api/classes')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { classes?: ClassSession[] } | null) => {
        if (data?.classes) setClasses(data.classes);
      })
      .catch(() => {});

    fetch('/api/announcements')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { announcements?: Announcement[] } | null) => {
        if (data?.announcements) setAnnouncements(data.announcements);
      })
      .catch(() => {});
  };

  if (activeSession) {
    return (
      <LiveClassroom
        session={activeSession}
        preJoin={preJoinSettings}
        localStream={localStream}
        authToken={adminToken}
        canSwitchProfiles={canSwitchProfiles}
        websocketSupported={websocketSupported}
        onRoleChange={(nextRole, nextName) => {
          setUserRole(nextRole);
          setUserName(nextName);
        }}
        onAnnouncementsSync={(list) => setAnnouncements(list)}
        onLeave={handleLeaveClassroom}
      />
    );
  }

  return (
    <>
      {adminOpen && adminToken && canAccessAdmin ? (
        <AdminDashboard
          classes={classes}
          announcements={announcements}
          users={users}
          userName={userName}
          userRole={userRole}
          adminName={adminAuthStatus?.adminName ?? PROFILE_PRESETS.Instructor.name}
          canSwitchProfiles={canSwitchProfiles}
          onChangeUserName={setUserName}
          onSwitchRole={handleSwitchProfile}
          onLogoutAdmin={handleLogoutAdmin}
          onCreateAnnouncement={handleCreateAnnouncement}
          onUpdateAnnouncement={handleUpdateAnnouncement}
          onDeleteAnnouncement={handleDeleteAnnouncement}
          onDeleteAllAnnouncements={handleDeleteAllAnnouncements}
          onCreateClass={handleCreateClass}
          onUpdateClass={handleUpdateClass}
          onDeleteClass={handleDeleteClass}
          onDeleteAllClasses={handleDeleteAllClasses}
          onCreateUser={handleCreateUser}
          onUpdateUser={handleUpdateUser}
          onDeleteUser={handleDeleteUser}
          onDeleteAllUsers={handleDeleteAllUsers}
          gradeOptions={gradeOptions}
          handledOptions={handledOptions}
          onSaveGradeOptions={handleSaveGradeOptions}
          onSaveHandledOptions={handleSaveHandledOptions}
          onJoinClassAsRole={(session, role) => {
            if (canSwitchProfiles) {
              const profile = getProfileForRole(role);
              setUserRole(profile.role);
              setUserName(profile.name);
              setPendingDefaultRole(profile.role);
              setPendingDefaultName(profile.name);
            } else {
              const effectiveRole: ParticipantRole = canTeach ? role : 'Student';
              setPendingDefaultRole(effectiveRole);
              setPendingDefaultName(userName);
            }
            setPendingSession(session);
          }}
          onBackToLobby={() => setAdminOpen(false)}
        />
      ) : (
        <ClassLobby
          classes={classes}
          announcements={announcements}
          userName={userName}
          userRole={userRole}
          userAvatarUrl={userAvatarUrl}
          contacts={contacts}
          contactsLoading={!contactsLoaded}
          canSwitchProfiles={canSwitchProfiles}
          canAccessAdmin={canAccessAdmin}
          adminAuthenticated={Boolean(adminToken)}
          onSwitchRole={handleSwitchProfile}
          onSelectClass={(session) => {
            setPendingDefaultRole(canTeach ? userRole : 'Student');
            setPendingDefaultName(userName);
            setPendingSession(session);
          }}
          onJoinByCode={handleJoinByCode}
          onOpenSchedule={() => void openAdminGate('schedule', 'owner')}
          onStartInstantClass={handleStartInstantClass}
          onOpenAdmin={() => void openAdminGate('admin', 'owner')}
          onOpenAccountLogin={() => void openAdminGate('account', 'account')}
          onOpenEditProfile={() => setProfileModalOpen(true)}
          onOpenMessagesWithContact={(contactName) => {
            setCallNotice(null);
            setSelectedContactName(contactName ?? null);
            setMessagesModalOpen(true);
          }}
          onStartDirectCall={(contact, type) => void handleStartDirectCall(contact, type)}
          onLogout={() => void handleLogoutAdmin()}
        />
      )}

      {callNotice && !messagesModalOpen && (
        <div
          role="status"
          data-testid="global-call-notice"
          className="fixed right-4 bottom-4 z-50 flex max-w-md items-center gap-3 rounded-2xl border-2 border-[#0B0F1A] bg-[#FFD426] px-4 py-3 text-xs font-extrabold text-[#0B0F1A] shadow-xl"
        >
          <span className="flex-1">{callNotice}</span>
          <button
            type="button"
            onClick={() => setCallNotice(null)}
            className="rounded-full border border-[#0B0F1A] bg-white px-2.5 py-1 text-[11px] font-extrabold hover:bg-slate-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {pendingSession && (
        <PreJoinModal
          session={pendingSession}
          defaultName={pendingDefaultName}
          defaultAvatarUrl={userAvatarUrl}
          defaultRole={pendingDefaultRole}
          gradeOptions={gradeOptions}
          handledOptions={handledOptions}
          canSwitchProfiles={canSwitchProfiles}
          canTeach={canTeach}
          onRequestOwnerUnlock={() => void openAdminGate('unlock-switch', 'owner')}
          onCancel={() => setPendingSession(null)}
          onEnterClass={handleEnterClassroom}
        />
      )}

      {scheduleOpen && adminToken && canAccessAdmin && (
        <ScheduleClassModal
          onClose={() => setScheduleOpen(false)}
          onCreateClass={handleCreateClass}
        />
      )}

      {messagesModalOpen && (
        <MessagesCallsModal
          userName={userName}
          userRole={userRole}
          userAvatarUrl={userAvatarUrl}
          contacts={contacts}
          directMessages={directMessages}
          initialSelectedContactName={selectedContactName}
          callNotice={callNotice}
          onClearCallNotice={() => setCallNotice(null)}
          onUpdateMyProfile={handleSaveUserProfile}
          onAddContact={handleAddContact}
          onSendMessage={handleSendDirectMessage}
          onStartCall={(contact, type) => void handleStartDirectCall(contact, type)}
          onClose={() => setMessagesModalOpen(false)}
        />
      )}

      {profileModalOpen && (
        <ProfileSetupModal
          initialName={userName}
          initialAvatarUrl={userAvatarUrl}
          initialGrade={userGrade}
          initialHandled={userHandled}
          gradeOptions={gradeOptions}
          handledOptions={handledOptions}
          onSave={handleSaveUserProfile}
          onClose={() => setProfileModalOpen(false)}
        />
      )}

      <ActiveCallOverlay
        activeCall={activeCall}
        incomingCall={incomingCall}
        callDurationSeconds={callDurationSeconds}
        isMuted={callMuted}
        isCameraOn={callCameraOn}
        localStream={callLocalStream}
        remoteStream={callRemoteStream}
        onToggleMute={handleToggleCallMute}
        onToggleCamera={handleToggleCallCamera}
        onAcceptIncoming={() => void handleAcceptIncomingCall()}
        onDeclineIncoming={handleDeclineIncomingCall}
        onEndCall={handleEndDirectCall}
      />

      {adminAuthModalOpen && (
        <AdminAuthModal
          status={adminAuthStatus}
          initialTab={authModalTab}
          gradeOptions={gradeOptions}
          handledOptions={handledOptions}
          loading={adminAuthBusy}
          error={adminAuthError}
          onSubmitSetup={handleSetupAdmin}
          onSubmitLogin={handleLoginAdmin}
          onSubmitAccountLogin={handleAccountLogin}
          onSubmitAccountRegister={handleAccountRegister}
          onClose={() => {
            setAdminAuthModalOpen(false);
            setPendingPostAuthTarget(null);
            setAdminAuthError('');
          }}
        />
      )}
    </>
  );
}

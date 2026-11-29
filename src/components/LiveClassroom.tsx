import {
  BarChart3,
  Check,
  Copy,
  FileImage,
  Film,
  Hand,
  LayoutGrid,
  Link2,
  Lock,
  LogOut,
  Megaphone,
  MessageSquare,
  Mic,
  MicOff,
  MonitorOff,
  MonitorUp,
  PenTool,
  Plus,
  Presentation,
  Send,
  Smile,
  Sparkles,
  UserSquare2,
  Users,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EMPTY_POLL } from '../data/seedClasses';
import type {
  Announcement,
  ChatMessage,
  ClassPoll,
  ClassSession,
  FloatingReaction,
  Participant,
  ParticipantRole,
  PreJoinSettings,
  SidePanelTab,
  StageLayout,
  VoicePresetId,
  WhiteboardStroke,
} from '../types/classroom';
import {
  buildInviteUrl,
  calculatePollResults,
  canUserShareScreen,
  createChatMessage,
  formatDuration,
  getInitials,
  getProfileForRole,
  isScreenTrackEvent,
  isSystemScreenShareBlock,
  nextUnreadChatCount,
  PROFILE_PRESETS,
  sortParticipants,
} from '../utils/classroom';
import { GirlVoiceProcessor, VOICE_PRESETS } from '../utils/voiceChanger';
import { VideoTile } from './VideoTile';
import { WhiteboardCanvas } from './WhiteboardCanvas';

interface LiveClassroomProps {
  session: ClassSession;
  preJoin: PreJoinSettings;
  localStream: MediaStream | null;
  authToken: string | null;
  canSwitchProfiles: boolean;
  websocketSupported?: boolean;
  onRoleChange?: (role: ParticipantRole, displayName: string) => void;
  onAnnouncementsSync?: (announcements: Announcement[]) => void;
  onLeave: () => void;
}

const REACTION_EMOJIS = ['👏', '💡', '👍', '🎉'];
const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
  iceCandidatePoolSize: 2,
};

function makeClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `peer-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function LiveClassroom({
  session,
  preJoin,
  localStream,
  authToken,
  canSwitchProfiles,
  websocketSupported = true,
  onRoleChange,
  onAnnouncementsSync,
  onLeave,
}: LiveClassroomProps) {
  const clientIdRef = useRef<string>(makeClientId());
  const clientId = clientIdRef.current;

  const [startedAt, setStartedAt] = useState<number>(() => Date.now());
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [layout, setLayout] = useState<StageLayout>('gallery');
  const [sidePanelOpen, setSidePanelOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [activeTab, setActiveTab] = useState<SidePanelTab>('chat');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [liveAnnouncementBanner, setLiveAnnouncementBanner] = useState<Announcement | null>(null);

  const initialSelf: Participant = useMemo(
    () => ({
      id: clientId,
      name: preJoin.displayName,
      role: preJoin.role,
      isSelf: true,
      isMuted: preJoin.isMuted,
      isCameraOn: preJoin.isCameraOn,
      isHandRaised: false,
      isSpeaking: !preJoin.isMuted,
      isScreenSharing: false,
      voiceMode: 'off',
      avatarUrl: preJoin.avatarUrl,
      initials: getInitials(preJoin.displayName),
      accentHue: '#FFD426',
    }),
    [clientId, preJoin]
  );

  const [participants, setParticipants] = useState<Participant[]>([initialSelf]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [chatInput, setChatInput] = useState('');
  const [poll, setPoll] = useState<ClassPoll>(EMPTY_POLL);
  const [creatingPoll, setCreatingPoll] = useState(false);
  const [newPollQuestion, setNewPollQuestion] = useState('');
  const [newPollOptionA, setNewPollOptionA] = useState('');
  const [newPollOptionB, setNewPollOptionB] = useState('');
  const [pollError, setPollError] = useState('');
  const [strokes, setStrokes] = useState<WhiteboardStroke[]>([]);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [reactionMenuOpen, setReactionMenuOpen] = useState(false);

  // Teacher Girl Voice Changer state
  const [voiceMenuOpen, setVoiceMenuOpen] = useState(false);
  const [voicePreset, setVoicePreset] = useState<VoicePresetId>('off');
  const [voiceSemitones, setVoiceSemitones] = useState<number>(0);
  const [voiceMonitor, setVoiceMonitor] = useState<boolean>(false);

  // Screen-sharing & WebRTC media state
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [remoteScreenStream, setRemoteScreenStream] = useState<MediaStream | null>(null);
  const [screenSharerId, setScreenSharerId] = useState<string | null>(null);
  const [screenStreamId, setScreenStreamId] = useState<string | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});

  // Presentation & Screen Share Studio fallback when system/iframe blocks getDisplayMedia
  const [screenStudioOpen, setScreenStudioOpen] = useState(false);
  const [screenStudioReason, setScreenStudioReason] = useState('');
  const [screenShareSource, setScreenShareSource] = useState<
    'display' | 'presentation' | 'video' | null
  >(null);
  const [slideTitle, setSlideTitle] = useState(() => `${session.title} — Lesson Overview`);
  const [slideNotes, setSlideNotes] = useState(
    '• Welcome to today’s live class session\n• Key concepts & walkthrough examples\n• Live Q&A in the classroom chat sidebar'
  );
  const [slideTheme, setSlideTheme] = useState<'royal' | 'gold' | 'dark'>('royal');
  const [slideImageUrl, setSlideImageUrl] = useState<string | null>(null);
  const [slideMediaError, setSlideMediaError] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const authTokenRef = useRef<string | null>(authToken);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceCandidatesRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const makingOfferRef = useRef<Map<string, boolean>>(new Map());
  const pendingNegotiationRef = useRef<Set<string>>(new Set());
  const screenSendersRef = useRef<Map<string, RTCRtpSender[]>>(new Map());
  const voiceProcessorRef = useRef<GirlVoiceProcessor | null>(null);
  const processedAudioTrackRef = useRef<MediaStreamTrack | null>(null);
  const localStreamRef = useRef<MediaStream | null>(localStream);
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const screenSharerIdRef = useRef<string | null>(null);
  const screenStreamIdRef = useRef<string | null>(null);
  const remoteStreamsRef = useRef<Record<string, MediaStream>>({});
  const preJoinRef = useRef<PreJoinSettings>(preJoin);
  const onAnnouncementsSyncRef = useRef(onAnnouncementsSync);
  const onRoleChangeRef = useRef(onRoleChange);
  const participantsRef = useRef<Participant[]>(participants);
  const isChatVisible = sidePanelOpen && activeTab === 'chat';
  const isChatVisibleRef = useRef<boolean>(isChatVisible);
  const seenMessageIdsRef = useRef<Set<string>>(new Set());

  const presentationIntervalRef = useRef<number | null>(null);
  const presentationImgRef = useRef<HTMLImageElement | null>(null);
  const presentationVideoElRef = useRef<HTMLVideoElement | null>(null);
  const presentationVideoUrlRef = useRef<string | null>(null);
  const slideConfigRef = useRef({
    title: slideTitle,
    notes: slideNotes,
    theme: slideTheme,
    imageUrl: slideImageUrl,
    sessionCode: session.code,
  });

  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    authTokenRef.current = authToken;
  }, [authToken]);

  useEffect(() => {
    onRoleChangeRef.current = onRoleChange;
  }, [onRoleChange]);

  useEffect(() => {
    slideConfigRef.current = {
      title: slideTitle,
      notes: slideNotes,
      theme: slideTheme,
      imageUrl: slideImageUrl,
      sessionCode: session.code,
    };
  }, [slideTitle, slideNotes, slideTheme, slideImageUrl, session.code]);

  useEffect(() => {
    if (!slideImageUrl) {
      presentationImgRef.current = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      presentationImgRef.current = img;
    };
    img.src = slideImageUrl;
  }, [slideImageUrl]);

  useEffect(() => {
    participantsRef.current = participants;
  }, [participants]);

  useEffect(() => {
    preJoinRef.current = preJoin;
  }, [preJoin]);

  useEffect(() => {
    onAnnouncementsSyncRef.current = onAnnouncementsSync;
  }, [onAnnouncementsSync]);

  useEffect(() => {
    isChatVisibleRef.current = isChatVisible;
    if (isChatVisible) {
      setUnreadCount(0);
    }
  }, [isChatVisible]);

  useEffect(() => {
    remoteStreamsRef.current = remoteStreams;
  }, [remoteStreams]);

  useEffect(() => {
    localStreamRef.current = localStream;
  }, [localStream]);

  useEffect(() => {
    localScreenStreamRef.current = localScreenStream;
  }, [localScreenStream]);

  useEffect(() => {
    screenSharerIdRef.current = screenSharerId;
  }, [screenSharerId]);

  useEffect(() => {
    screenStreamIdRef.current = screenStreamId;
  }, [screenStreamId]);

  const selfUser = useMemo(
    () => participants.find((p) => p.id === clientId) ?? initialSelf,
    [participants, clientId, initialSelf]
  );

  const isInstructor = canUserShareScreen(selfUser.role);
  const isLocalScreenSharing = Boolean(localScreenStream);
  const activeScreenStream = localScreenStream ?? remoteScreenStream;
  const screenSharer = useMemo(
    () => participants.find((p) => p.id === screenSharerId) ?? null,
    [participants, screenSharerId]
  );

  const sortedParticipants = useMemo(() => sortParticipants(participants), [participants]);
  const featuredSpeaker = useMemo(
    () =>
      sortedParticipants.find((p) => p.isSpeaking) ??
      sortedParticipants.find((p) => p.role === 'Instructor') ??
      sortedParticipants[0],
    [sortedParticipants]
  );

  const pollSummary = useMemo(() => calculatePollResults(poll), [poll]);
  const raisedHandsCount = useMemo(
    () => participants.filter((p) => p.isHandRaised).length,
    [participants]
  );

  const sendWs = useCallback(
    (payload: Record<string, unknown>) => {
      const sock = wsRef.current;
      if (sock && sock.readyState === WebSocket.OPEN) {
        sock.send(JSON.stringify(payload));
        return;
      }
      const actionType = String(payload.type ?? '');
      if (
        !actionType ||
        actionType === 'webrtc:signal' ||
        actionType === 'reaction:send'
      ) {
        return;
      }
      void fetch(`/api/rooms/${encodeURIComponent(session.code)}/action`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authTokenRef.current ? { Authorization: `Bearer ${authTokenRef.current}` } : {}),
        },
        body: JSON.stringify({
          clientId,
          action: payload,
        }),
      }).catch(() => {});
    },
    [clientId, session.code]
  );

  const showNotice = useCallback((text: string) => {
    setNotice(text);
    window.setTimeout(() => {
      setNotice((current) => (current === text ? null : current));
    }, 3500);
  }, []);

  // Attach active screen share stream to main <video> element (re-runs when switching back from whiteboard)
  useEffect(() => {
    const el = screenVideoRef.current;
    if (!el) return;
    el.srcObject = activeScreenStream ?? null;
    if (!activeScreenStream) return;

    const tryPlay = () => {
      el.play().catch(() => {
        el.muted = true;
        el.play().catch(() => {});
      });
    };

    tryPlay();
    el.addEventListener('loadedmetadata', tryPlay);
    const videoTracks = activeScreenStream.getVideoTracks();
    for (const vt of videoTracks) {
      vt.addEventListener('unmute', tryPlay);
    }
    return () => {
      el.removeEventListener('loadedmetadata', tryPlay);
      for (const vt of videoTracks) {
        vt.removeEventListener('unmute', tryPlay);
      }
    };
  }, [activeScreenStream, layout]);

  // Real elapsed timer synced to server startedAt
  useEffect(() => {
    const updateClock = () => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
    };
    updateClock();
    const timer = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);

  useEffect(() => {
    if (isChatVisible) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, isChatVisible]);

  const closePeerConnection = useCallback((peerId: string) => {
    const pc = peersRef.current.get(peerId);
    if (pc) {
      pc.close();
      peersRef.current.delete(peerId);
    }
    pendingIceCandidatesRef.current.delete(peerId);
    makingOfferRef.current.delete(peerId);
    pendingNegotiationRef.current.delete(peerId);
    screenSendersRef.current.delete(peerId);
    if (screenSharerIdRef.current === peerId) {
      setRemoteScreenStream(null);
    }
    setRemoteStreams((prev) => {
      if (!(peerId in prev)) return prev;
      const next = { ...prev };
      delete next[peerId];
      remoteStreamsRef.current = next;
      return next;
    });
  }, []);

  const ensurePeerConnection = useCallback(
    (peerId: string) => {
      const existing = peersRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(ICE_SERVERS);
      peersRef.current.set(peerId, pc);

      // Attach local camera/mic tracks (swapping processed girl-voice audio track if active)
      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          if (track.kind === 'audio' && processedAudioTrackRef.current) {
            pc.addTrack(processedAudioTrackRef.current, localStreamRef.current);
          } else {
            pc.addTrack(track, localStreamRef.current);
          }
        }
      }

      // Attach local screen share tracks if currently sharing
      if (localScreenStreamRef.current) {
        const senders: RTCRtpSender[] = [];
        for (const track of localScreenStreamRef.current.getTracks()) {
          senders.push(pc.addTrack(track, localScreenStreamRef.current));
        }
        screenSendersRef.current.set(peerId, senders);
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendWs({
            type: 'webrtc:signal',
            toId: peerId,
            signalType: 'ice-candidate',
            payload: event.candidate,
          });
        }
      };

      pc.ontrack = (event) => {
        const incomingStream = event.streams[0] ?? new MediaStream([event.track]);
        const isScreen = isScreenTrackEvent({
          streamId: incomingStream.id,
          trackKind: event.track.kind,
          trackLabel: event.track.label,
          peerId,
          screenSharerId: screenSharerIdRef.current,
          expectedScreenStreamId: screenStreamIdRef.current,
          knownCameraStreamId: remoteStreamsRef.current[peerId]?.id ?? null,
        });

        if (isScreen) {
          setRemoteScreenStream(incomingStream);
          const clearIfStopped = () => {
            setRemoteScreenStream((curr) => (curr?.id === incomingStream.id ? null : curr));
          };
          event.track.addEventListener('ended', clearIfStopped);
          return;
        }

        setRemoteStreams((prev) => {
          const next = { ...prev, [peerId]: incomingStream };
          remoteStreamsRef.current = next;
          return next;
        });
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          closePeerConnection(peerId);
        }
      };

      return pc;
    },
    [closePeerConnection, sendWs]
  );

  const createAndSendOffer = useCallback(
    async (peerId: string) => {
      const pc = ensurePeerConnection(peerId);
      if (makingOfferRef.current.get(peerId) || pc.signalingState !== 'stable') {
        pendingNegotiationRef.current.add(peerId);
        return;
      }
      makingOfferRef.current.set(peerId, true);
      try {
        const offer = await pc.createOffer();
        if (pc.signalingState !== 'stable') {
          pendingNegotiationRef.current.add(peerId);
          return;
        }
        await pc.setLocalDescription(offer);
        sendWs({
          type: 'webrtc:signal',
          toId: peerId,
          signalType: 'offer',
          payload: pc.localDescription ?? offer,
        });
      } catch {
        // Ignore transient negotiation errors
      } finally {
        makingOfferRef.current.set(peerId, false);
      }
    },
    [ensurePeerConnection, sendWs]
  );

  // Connect WebSocket room & WebRTC signaling (with clean HTTP fallback when WS is unavailable)
  useEffect(() => {
    let active = true;
    let reconnectTimer: number | null = null;
    let httpPollTimer: number | null = null;
    let wsEverOpened = false;

    const applyRoomSyncPayload = (data: Record<string, unknown>, initiateWebRtcOffers: boolean) => {
      if (typeof data.startedAt === 'number') setStartedAt(data.startedAt);
      const nextSharerId = (data.screenSharerId as string | null) ?? null;
      const nextStreamId = (data.screenStreamId as string | null) ?? null;
      screenSharerIdRef.current = nextSharerId;
      screenStreamIdRef.current = nextStreamId;
      setScreenSharerId(nextSharerId);
      setScreenStreamId(nextStreamId);

      if (Array.isArray(data.participants)) {
        const list = (data.participants as Participant[]).map((p) => ({
          ...p,
          isSelf: p.id === clientId,
        }));
        setParticipants(list);

        const selfSynced = list.find((p) => p.id === clientId);
        if (
          selfSynced &&
          (selfSynced.role !== preJoinRef.current.role ||
            selfSynced.name !== preJoinRef.current.displayName)
        ) {
          onRoleChangeRef.current?.(selfSynced.role, selfSynced.name);
        }

        if (initiateWebRtcOffers) {
          for (const p of list) {
            if (p.id !== clientId && clientId > p.id) {
              createAndSendOffer(p.id);
            }
          }
        }
      }

      if (Array.isArray(data.messages)) {
        const incomingList = data.messages as ChatMessage[];
        const mapped = incomingList.map((m) => ({
          ...m,
          isSelf: m.senderId
            ? m.senderId === clientId
            : m.senderName === preJoinRef.current.displayName,
        }));
        let newlyAddedFromOthers = 0;
        for (const m of mapped) {
          if (!seenMessageIdsRef.current.has(m.id)) {
            seenMessageIdsRef.current.add(m.id);
            if (!m.isSelf) newlyAddedFromOthers += 1;
          }
        }
        setMessages(mapped);
        if (isChatVisibleRef.current) {
          setUnreadCount(0);
        } else if (newlyAddedFromOthers > 0) {
          setUnreadCount((prev) => prev + newlyAddedFromOthers);
        }
      }

      if (data.poll) {
        setPoll((prev) => ({
          ...(data.poll as ClassPoll),
          votedOptionId: prev.votedOptionId ?? null,
        }));
      }
      if (Array.isArray(data.strokes)) {
        setStrokes(data.strokes as WhiteboardStroke[]);
      }
    };

    const startHttpRoomFallback = async () => {
      if (!active || httpPollTimer !== null) return;
      const settings = preJoinRef.current;
      try {
        const joinRes = await fetch(`/api/rooms/${encodeURIComponent(session.code)}/join`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authTokenRef.current ? { Authorization: `Bearer ${authTokenRef.current}` } : {}),
          },
          body: JSON.stringify({
            clientId,
            authToken: authTokenRef.current ?? undefined,
            participant: {
              id: clientId,
              name: settings.displayName,
              role: settings.role,
              isMuted: settings.isMuted,
              isCameraOn: settings.isCameraOn,
              isHandRaised: false,
              isSpeaking: !settings.isMuted,
              avatarUrl: settings.avatarUrl,
              initials: getInitials(settings.displayName),
              accentHue: '#FFD426',
            },
          }),
        });
        if (joinRes.ok && active) {
          const joinData = (await joinRes.json().catch(() => null)) as Record<string, unknown> | null;
          if (joinData) {
            applyRoomSyncPayload(joinData, false);
          }
        }
      } catch {
        // Keep local self tile usable if offline
      }

      if (!active || httpPollTimer !== null) return;
      httpPollTimer = window.setInterval(async () => {
        if (!active || document.visibilityState !== 'visible') return;
        try {
          const stateRes = await fetch(`/api/rooms/${encodeURIComponent(session.code)}/state`);
          if (stateRes.ok && active) {
            const stateData = (await stateRes.json().catch(() => null)) as Record<string, unknown> | null;
            if (stateData) {
              applyRoomSyncPayload(stateData, false);
            }
          }
        } catch {
          // Ignore transient polling errors
        }
      }, 2500);
    };

    function connect() {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        wsEverOpened = true;
        const settings = preJoinRef.current;
        ws.send(
          JSON.stringify({
            type: 'room:join',
            roomCode: session.code,
            clientId,
            authToken: authTokenRef.current ?? undefined,
            participant: {
              id: clientId,
              name: settings.displayName,
              role: settings.role,
              isMuted: settings.isMuted,
              isCameraOn: settings.isCameraOn,
              isHandRaised: false,
              isSpeaking: !settings.isMuted,
              avatarUrl: settings.avatarUrl,
              initials: getInitials(settings.displayName),
              accentHue: '#FFD426',
            },
          })
        );
      };

      ws.onmessage = async (event) => {
        if (!active) return;
        let data: Record<string, unknown>;
        try {
          data = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = String(data.type ?? '');

        if (type === 'room:error') {
          showNotice(String(data.error ?? 'Action not permitted.'));
          return;
        }

        if (type === 'room:sync') {
          applyRoomSyncPayload(data, true);
          return;
        }

        if (type === 'room:participant-joined') {
          const joined = data.participant as Participant | undefined;
          if (Array.isArray(data.participants)) {
            setParticipants(
              (data.participants as Participant[]).map((p) => ({
                ...p,
                isSelf: p.id === clientId,
              }))
            );
          }
          if (joined && joined.id !== clientId) {
            if (clientId > joined.id || localScreenStreamRef.current) {
              createAndSendOffer(joined.id);
            }
          }
          return;
        }

        if (type === 'room:participant-left') {
          const leftId = String(data.participantId ?? '');
          if (leftId) closePeerConnection(leftId);
          if (Array.isArray(data.participants)) {
            setParticipants(
              (data.participants as Participant[]).map((p) => ({
                ...p,
                isSelf: p.id === clientId,
              }))
            );
          }
          if ('screenSharerId' in data && !data.screenSharerId) {
            screenSharerIdRef.current = null;
            screenStreamIdRef.current = null;
            setScreenSharerId(null);
            setScreenStreamId(null);
            setRemoteScreenStream(null);
          }
          return;
        }

        if (type === 'room:participants' && Array.isArray(data.participants)) {
          setParticipants(
            (data.participants as Participant[]).map((p) => ({
              ...p,
              isSelf: p.id === clientId,
            }))
          );
          return;
        }

        if (type === 'room:screen-state') {
          const nextSharerId = (data.screenSharerId as string | null) ?? null;
          const nextStreamId = (data.screenStreamId as string | null) ?? null;
          screenSharerIdRef.current = nextSharerId;
          screenStreamIdRef.current = nextStreamId;
          setScreenSharerId(nextSharerId);
          setScreenStreamId(nextStreamId);
          if (!nextSharerId) {
            setRemoteScreenStream(null);
          } else if (nextSharerId !== clientId && nextStreamId) {
            const candidate = remoteStreamsRef.current[nextSharerId];
            if (candidate && candidate.id === nextStreamId) {
              setRemoteScreenStream(candidate);
              setRemoteStreams((prev) => {
                const copy = { ...prev };
                delete copy[nextSharerId];
                remoteStreamsRef.current = copy;
                return copy;
              });
            }
          }
          if (Array.isArray(data.participants)) {
            setParticipants(
              (data.participants as Participant[]).map((p) => ({
                ...p,
                isSelf: p.id === clientId,
              }))
            );
          }
          return;
        }

        if (type === 'chat:message' && data.message) {
          const incoming = data.message as ChatMessage;
          if (seenMessageIdsRef.current.has(incoming.id)) return;
          seenMessageIdsRef.current.add(incoming.id);

          const isFromSelf = incoming.senderId
            ? incoming.senderId === clientId
            : incoming.senderName === preJoinRef.current.displayName;

          setMessages((prev) =>
            prev.some((m) => m.id === incoming.id)
              ? prev
              : [
                  ...prev,
                  {
                    ...incoming,
                    isSelf: isFromSelf,
                  },
                ]
          );

          setUnreadCount((count) =>
            nextUnreadChatCount({
              currentUnread: count,
              isChatOpen: isChatVisibleRef.current,
              isFromSelf,
            })
          );
          return;
        }

        if (type === 'poll:updated' && data.poll) {
          const updatedPoll = data.poll as ClassPoll;
          setPoll((prev) => ({
            ...updatedPoll,
            votedOptionId: prev.id === updatedPoll.id ? prev.votedOptionId ?? null : null,
          }));
          return;
        }

        if (type === 'whiteboard:stroke' && data.stroke) {
          const stroke = data.stroke as WhiteboardStroke;
          setStrokes((prev) => (prev.some((s) => s.id === stroke.id) ? prev : [...prev, stroke]));
          return;
        }

        if (type === 'whiteboard:sync' && Array.isArray(data.strokes)) {
          setStrokes(data.strokes as WhiteboardStroke[]);
          return;
        }

        if (type === 'reaction:event' && data.reaction) {
          const reaction = data.reaction as FloatingReaction;
          setReactions((prev) =>
            prev.some((r) => r.id === reaction.id) ? prev : [...prev, reaction]
          );
          window.setTimeout(() => {
            setReactions((prev) => prev.filter((r) => r.id !== reaction.id));
          }, 2100);
          return;
        }

        if (type === 'instructor:muted-students') {
          if (localStreamRef.current) {
            localStreamRef.current.getAudioTracks().forEach((t) => {
              t.enabled = false;
            });
          }
          showNotice('Instructor muted student microphones.');
          return;
        }

        if (type === 'announcements:updated' && Array.isArray(data.announcements)) {
          const list = data.announcements as Announcement[];
          onAnnouncementsSyncRef.current?.(list);
          if (list.length > 0) {
            setLiveAnnouncementBanner(list[0]);
          } else {
            setLiveAnnouncementBanner(null);
          }
          return;
        }

        if (type === 'webrtc:signal') {
          const fromId = String(data.fromId ?? '');
          const signalType = String(data.signalType ?? '');
          const payload = data.payload;
          if (!fromId || !payload) return;

          const pc = ensurePeerConnection(fromId);
          const polite = clientId < fromId;
          try {
            if (signalType === 'offer') {
              const offerCollision =
                makingOfferRef.current.get(fromId) || pc.signalingState !== 'stable';
              if (!polite && offerCollision) {
                return;
              }
              if (offerCollision) {
                pendingNegotiationRef.current.add(fromId);
                await pc.setLocalDescription({ type: 'rollback' });
              }
              await pc.setRemoteDescription(
                new RTCSessionDescription(payload as RTCSessionDescriptionInit)
              );
              const queued = pendingIceCandidatesRef.current.get(fromId) ?? [];
              pendingIceCandidatesRef.current.delete(fromId);
              for (const cand of queued) {
                await pc.addIceCandidate(new RTCIceCandidate(cand));
              }
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              sendWs({
                type: 'webrtc:signal',
                toId: fromId,
                signalType: 'answer',
                payload: pc.localDescription ?? answer,
              });
              if (pendingNegotiationRef.current.has(fromId)) {
                pendingNegotiationRef.current.delete(fromId);
                createAndSendOffer(fromId);
              }
            } else if (signalType === 'answer') {
              if (pc.signalingState !== 'have-local-offer') return;
              await pc.setRemoteDescription(
                new RTCSessionDescription(payload as RTCSessionDescriptionInit)
              );
              const queued = pendingIceCandidatesRef.current.get(fromId) ?? [];
              pendingIceCandidatesRef.current.delete(fromId);
              for (const cand of queued) {
                await pc.addIceCandidate(new RTCIceCandidate(cand));
              }
              if (pendingNegotiationRef.current.has(fromId)) {
                pendingNegotiationRef.current.delete(fromId);
                createAndSendOffer(fromId);
              }
            } else if (signalType === 'ice-candidate') {
              if (!pc.remoteDescription) {
                const list = pendingIceCandidatesRef.current.get(fromId) ?? [];
                list.push(payload as RTCIceCandidateInit);
                pendingIceCandidatesRef.current.set(fromId, list);
              } else {
                await pc.addIceCandidate(new RTCIceCandidate(payload as RTCIceCandidateInit));
              }
            }
          } catch {
            // Ignore stale signaling states
          }
        }
      };

      ws.onclose = () => {
        if (!active) return;
        if (!wsEverOpened) {
          void startHttpRoomFallback();
          return;
        }
        reconnectTimer = window.setTimeout(connect, 2000);
      };
    }

    if (websocketSupported) {
      connect();
    } else {
      void startHttpRoomFallback();
    }

    return () => {
      active = false;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (httpPollTimer) window.clearInterval(httpPollTimer);
      wsRef.current?.close();
      wsRef.current = null;
      if (!wsEverOpened) {
        fetch(`/api/rooms/${encodeURIComponent(session.code)}/leave`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clientId }),
          keepalive: true,
        }).catch(() => {});
      }
      for (const peerId of Array.from(peersRef.current.keys())) {
        closePeerConnection(peerId);
      }
    };
  }, [
    clientId,
    closePeerConnection,
    createAndSendOffer,
    ensurePeerConnection,
    sendWs,
    session.code,
    showNotice,
    websocketSupported,
  ]);

  const cleanupScreenResources = useCallback(() => {
    if (presentationIntervalRef.current !== null) {
      window.clearInterval(presentationIntervalRef.current);
      presentationIntervalRef.current = null;
    }
    if (presentationVideoElRef.current) {
      presentationVideoElRef.current.pause();
      presentationVideoElRef.current.src = '';
      presentationVideoElRef.current = null;
    }
    if (presentationVideoUrlRef.current) {
      URL.revokeObjectURL(presentationVideoUrlRef.current);
      presentationVideoUrlRef.current = null;
    }
  }, []);

  // Cleanup camera, voice processor & screen streams on unmount
  useEffect(() => {
    return () => {
      voiceProcessorRef.current?.stop();
      voiceProcessorRef.current = null;
      cleanupScreenResources();
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (localScreenStreamRef.current) {
        localScreenStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [cleanupScreenResources]);

  const stopScreenShare = useCallback(() => {
    cleanupScreenResources();
    const stream = localScreenStreamRef.current;
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
    }
    localScreenStreamRef.current = null;
    screenSharerIdRef.current = null;
    screenStreamIdRef.current = null;
    setLocalScreenStream(null);
    setScreenSharerId(null);
    setScreenStreamId(null);
    setScreenShareSource(null);

    setParticipants((prev) =>
      prev.map((p) => (p.id === clientId ? { ...p, isScreenSharing: false } : p))
    );
    sendWs({ type: 'screen:state', isSharing: false, streamId: null });

    // Remove screen senders from active RTCPeerConnections and renegotiate
    for (const [peerId, senders] of screenSendersRef.current.entries()) {
      const pc = peersRef.current.get(peerId);
      if (pc) {
        for (const sender of senders) {
          try {
            pc.removeTrack(sender);
          } catch {
            // Ignore if already removed
          }
        }
        createAndSendOffer(peerId);
      }
    }
    screenSendersRef.current.clear();
  }, [cleanupScreenResources, clientId, createAndSendOffer, sendWs]);

  const activateScreenStream = useCallback(
    (stream: MediaStream, source: 'display' | 'presentation' | 'video') => {
      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack) {
        videoTrack.addEventListener('ended', () => {
          if (localScreenStreamRef.current?.id === stream.id) {
            stopScreenShare();
          }
        });
      }

      localScreenStreamRef.current = stream;
      screenSharerIdRef.current = clientId;
      screenStreamIdRef.current = stream.id;
      setLocalScreenStream(stream);
      setScreenSharerId(clientId);
      setScreenStreamId(stream.id);
      setScreenShareSource(source);
      setScreenStudioOpen(false);
      setSlideMediaError('');

      setParticipants((prev) =>
        prev.map((p) => ({
          ...p,
          isScreenSharing: p.id === clientId,
        }))
      );

      // Announce screen state BEFORE sending SDP offers so receivers know streamId on track arrival
      sendWs({
        type: 'screen:state',
        isSharing: true,
        streamId: stream.id,
      });

      // Add screen stream tracks to every active peer in the room and negotiate
      for (const peer of participantsRef.current) {
        if (peer.id === clientId) continue;
        const alreadyExists = peersRef.current.has(peer.id);
        const pc = ensurePeerConnection(peer.id);
        if (alreadyExists) {
          const senders: RTCRtpSender[] = [];
          for (const track of stream.getTracks()) {
            senders.push(pc.addTrack(track, stream));
          }
          screenSendersRef.current.set(peer.id, senders);
        }
        createAndSendOffer(peer.id);
      }
    },
    [clientId, createAndSendOffer, ensurePeerConnection, sendWs, stopScreenShare]
  );

  const replaceAudioTrackOnPeers = useCallback((nextTrack: MediaStreamTrack | null) => {
    if (!nextTrack) return;
    for (const pc of peersRef.current.values()) {
      for (const sender of pc.getSenders()) {
        if (sender.track && sender.track.kind === 'audio') {
          sender.replaceTrack(nextTrack).catch(() => {});
        }
      }
    }
  }, []);

  const applyVoicePreset = useCallback(
    (nextPresetId: VoicePresetId, customSemitones?: number, customMonitor?: boolean) => {
      const preset = VOICE_PRESETS.find((p) => p.id === nextPresetId) ?? VOICE_PRESETS[0];
      const targetSemitones = customSemitones ?? preset.semitones;
      const targetMonitor = customMonitor ?? voiceMonitor;

      setVoicePreset(nextPresetId);
      setVoiceSemitones(targetSemitones);
      setVoiceMonitor(targetMonitor);

      setParticipants((prev) =>
        prev.map((p) => (p.id === clientId ? { ...p, voiceMode: nextPresetId } : p))
      );
      sendWs({ type: 'participant:voice-mode', voiceMode: nextPresetId });

      const rawMicStream = localStreamRef.current;
      const rawMicTrack = rawMicStream?.getAudioTracks()[0] ?? null;

      if (nextPresetId === 'off' || Math.abs(targetSemitones) < 0.1) {
        voiceProcessorRef.current?.stop();
        processedAudioTrackRef.current = null;
        replaceAudioTrackOnPeers(rawMicTrack);
        return;
      }

      if (rawMicStream && rawMicTrack) {
        if (!voiceProcessorRef.current) {
          voiceProcessorRef.current = new GirlVoiceProcessor();
        }
        const processedStream = voiceProcessorRef.current.start(
          rawMicStream,
          preset,
          targetSemitones,
          targetMonitor
        );
        const processedTrack = processedStream?.getAudioTracks()[0] ?? null;
        if (processedTrack) {
          processedAudioTrackRef.current = processedTrack;
          replaceAudioTrackOnPeers(processedTrack);
        }
      }
    },
    [clientId, replaceAudioTrackOnPeers, sendWs, voiceMonitor]
  );

  const handleSwitchRole = (nextRole: ParticipantRole) => {
    if (!canSwitchProfiles) {
      showNotice('Only the authorized owner can switch profiles.');
      return;
    }
    if (nextRole === selfUser.role) return;

    if (nextRole !== 'Instructor') {
      if (localScreenStreamRef.current) {
        stopScreenShare();
      }
      setScreenStudioOpen(false);
      if (voicePreset !== 'off') {
        applyVoicePreset('off', 0, false);
      }
      setVoiceMenuOpen(false);
    }

    const nextProfileName = getProfileForRole(nextRole).name;
    const nextInitials = getInitials(nextProfileName);

    setParticipants((prev) =>
      prev.map((p) =>
        p.id === clientId
          ? {
              ...p,
              name: nextProfileName,
              initials: nextInitials,
              role: nextRole,
              isScreenSharing: nextRole === 'Instructor' ? p.isScreenSharing : false,
              voiceMode: nextRole === 'Instructor' ? p.voiceMode : 'off',
            }
          : p
      )
    );
    sendWs({
      type: 'participant:switch-role',
      authToken: authTokenRef.current ?? undefined,
      role: nextRole,
      name: nextProfileName,
      initials: nextInitials,
    });
    onRoleChange?.(nextRole, nextProfileName);
    showNotice(
      nextRole === 'Instructor'
        ? `Switched to ${nextProfileName} (Teacher) — screen share and voice changer unlocked.`
        : `Switched to ${nextProfileName} (Student).`
    );
  };

  const startPresentationShare = () => {
    cleanupScreenResources();
    if (localScreenStreamRef.current) {
      localScreenStreamRef.current.getTracks().forEach((t) => t.stop());
    }

    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext('2d');
    if (!ctx || typeof canvas.captureStream !== 'function') {
      setSlideMediaError('Live slide capture is not supported in this browser.');
      return;
    }

    const drawSlideFrame = () => {
      const cfg = slideConfigRef.current;
      const w = canvas.width;
      const h = canvas.height;

      const grad = ctx.createLinearGradient(0, 0, w, h);
      if (cfg.theme === 'gold') {
        grad.addColorStop(0, '#FFFDF2');
        grad.addColorStop(1, '#FFD426');
      } else if (cfg.theme === 'dark') {
        grad.addColorStop(0, '#091645');
        grad.addColorStop(1, '#0F172A');
      } else {
        grad.addColorStop(0, '#0D2572');
        grad.addColorStop(0.55, '#1D4ED8');
        grad.addColorStop(1, '#091645');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      const isLightTheme = cfg.theme === 'gold';
      const primaryText = isLightTheme ? '#0B0F1A' : '#FFFFFF';
      const secondaryText = isLightTheme ? '#1E293B' : '#DBEAFE';

      // Top BrightHall Header Bar
      ctx.fillStyle = isLightTheme ? '#0B0F1A' : '#FFD426';
      ctx.fillRect(0, 0, w, 72);
      ctx.fillStyle = isLightTheme ? '#FFD426' : '#0B0F1A';
      ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
      ctx.fillText('BrightHall Live Presentation', 44, 46);
      ctx.font = 'bold 20px monospace';
      ctx.fillText(`ROOM ${cfg.sessionCode}`, w - 230, 45);

      const hasImg = Boolean(presentationImgRef.current && cfg.imageUrl);
      const contentWidth = hasImg ? 640 : w - 104;

      // Slide Title
      ctx.fillStyle = primaryText;
      ctx.font = '800 44px system-ui, -apple-system, sans-serif';
      const titleWords = (cfg.title.trim() || 'Live Lesson Presentation').split(/\s+/);
      let titleLine = '';
      let titleY = 148;
      for (const word of titleWords) {
        const test = titleLine ? `${titleLine} ${word}` : word;
        if (ctx.measureText(test).width > contentWidth) {
          ctx.fillText(titleLine, 52, titleY);
          titleLine = word;
          titleY += 54;
        } else {
          titleLine = test;
        }
      }
      if (titleLine) {
        ctx.fillText(titleLine, 52, titleY);
        titleY += 54;
      }

      // Accent rule
      ctx.fillStyle = isLightTheme ? '#1D4ED8' : '#FFD426';
      ctx.fillRect(52, titleY - 22, 120, 6);

      // Slide Bullet Notes
      ctx.fillStyle = secondaryText;
      ctx.font = '600 26px system-ui, -apple-system, sans-serif';
      let noteY = titleY + 26;
      for (const rawLine of cfg.notes.split('\n')) {
        if (noteY > h - 70) break;
        const words = rawLine.trim().split(/\s+/);
        let line = '';
        for (const word of words) {
          const test = line ? `${line} ${word}` : word;
          if (ctx.measureText(test).width > contentWidth) {
            ctx.fillText(line, 52, noteY);
            line = word;
            noteY += 38;
          } else {
            line = test;
          }
        }
        if (line) {
          ctx.fillText(line, 52, noteY);
          noteY += 42;
        }
      }

      // Optional uploaded slide image card
      if (hasImg && presentationImgRef.current) {
        const img = presentationImgRef.current;
        const boxX = 730;
        const boxY = 120;
        const boxW = 498;
        const boxH = 510;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(boxX - 6, boxY - 6, boxW + 12, boxH + 12);
        const scale = Math.min(boxW / img.width, boxH / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        ctx.drawImage(
          img,
          boxX + (boxW - drawW) / 2,
          boxY + (boxH - drawH) / 2,
          drawW,
          drawH
        );
      }

      // Subtle footer bar
      ctx.fillStyle = isLightTheme ? 'rgba(11,15,26,0.65)' : 'rgba(255,255,255,0.65)';
      ctx.font = '600 18px system-ui, -apple-system, sans-serif';
      ctx.fillText(`Shared live by ${selfUser.name} · ${new Date().toLocaleTimeString()}`, 52, h - 28);
    };

    drawSlideFrame();
    presentationIntervalRef.current = window.setInterval(drawSlideFrame, 250);
    const stream = canvas.captureStream(24);
    activateScreenStream(stream, 'presentation');
    showNotice('Sharing live presentation slide deck with the classroom.');
  };

  const handleSlideImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setSlideMediaError('Please choose a PNG, JPG, or WebP slide image.');
      return;
    }
    setSlideMediaError('');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSlideImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleVideoFileShare = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSlideMediaError('');
    cleanupScreenResources();
    if (localScreenStreamRef.current) {
      localScreenStreamRef.current.getTracks().forEach((t) => t.stop());
    }

    try {
      const url = URL.createObjectURL(file);
      presentationVideoUrlRef.current = url;
      const vid = document.createElement('video');
      vid.src = url;
      vid.loop = true;
      vid.muted = true;
      vid.playsInline = true;
      presentationVideoElRef.current = vid;

      await vid.play();
      const capVid = vid as HTMLVideoElement & {
        captureStream?: () => MediaStream;
        mozCaptureStream?: () => MediaStream;
      };
      const stream =
        typeof capVid.captureStream === 'function'
          ? capVid.captureStream()
          : typeof capVid.mozCaptureStream === 'function'
          ? capVid.mozCaptureStream()
          : null;

      if (!stream || stream.getVideoTracks().length === 0) {
        cleanupScreenResources();
        setSlideMediaError('Browser could not capture video file stream. Try Live Slide Deck.');
        return;
      }
      activateScreenStream(stream, 'video');
      showNotice(`Sharing lesson video: ${file.name}`);
    } catch {
      cleanupScreenResources();
      setSlideMediaError('Could not play this video file. Try MP4/WebM or Live Slide Deck.');
    }
  };

  const toggleScreenShare = async () => {
    if (localScreenStreamRef.current) {
      stopScreenShare();
      return;
    }

    const docWithPolicy = document as Document & {
      featurePolicy?: { allowsFeature?: (f: string) => boolean };
      permissionsPolicy?: { allowsFeature?: (f: string) => boolean };
    };
    const policyApi = docWithPolicy.permissionsPolicy ?? docWithPolicy.featurePolicy;
    const featureAllowed =
      typeof policyApi?.allowsFeature === 'function'
        ? policyApi.allowsFeature('display-capture')
        : null;

    if (!navigator.mediaDevices?.getDisplayMedia) {
      setScreenStudioReason(
        'Native screen capture is unavailable in this browser or embedded preview. Use Presentation Share below to broadcast slides or media live.'
      );
      setScreenStudioOpen(true);
      return;
    }

    const startedAtMs = performance.now();
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: true,
        });
      } catch (firstErr) {
        const firstErrName = firstErr instanceof Error ? firstErr.name : '';
        const firstErrMsg = firstErr instanceof Error ? firstErr.message : '';
        const firstBlocked = isSystemScreenShareBlock({
          errorName: firstErrName,
          errorMessage: firstErrMsg,
          elapsedMs: performance.now() - startedAtMs,
          featureAllowed,
        });
        if (firstErrName === 'AbortError' || firstBlocked) {
          throw firstErr;
        }
        // Retry video-only capture in case system/tab audio permission failed
        stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      }

      activateScreenStream(stream, 'display');
    } catch (err) {
      const errorName = err instanceof Error ? err.name : '';
      const errorMessage = err instanceof Error ? err.message : '';
      const elapsedMs = performance.now() - startedAtMs;
      const blockedBySystem = isSystemScreenShareBlock({
        errorName,
        errorMessage,
        elapsedMs,
        featureAllowed,
      });

      if (blockedBySystem) {
        setScreenStudioReason(
          'Your browser or system blocked OS screen capture (often caused by embedded preview permissions or macOS/Windows Screen Recording settings). Launch a Live Slide Deck or Lesson Video below to share with students right away, or retry system capture.'
        );
        setScreenStudioOpen(true);
      } else if (errorName === 'NotAllowedError' || errorName === 'AbortError') {
        showNotice('Screen sharing cancelled.');
      } else {
        setScreenStudioReason(
          'Screen capture could not start on this device. Share a Live Slide Deck or Lesson Video below instead.'
        );
        setScreenStudioOpen(true);
      }
    }
  };

  const toggleSelfMute = () => {
    const nextMuted = !selfUser.isMuted;
    if (localStream) {
      localStream.getAudioTracks().forEach((t) => {
        t.enabled = !nextMuted;
      });
    }
    setParticipants((prev) =>
      prev.map((p) =>
        p.id === clientId ? { ...p, isMuted: nextMuted, isSpeaking: !nextMuted } : p
      )
    );
    sendWs({
      type: 'participant:update',
      patch: { isMuted: nextMuted, isSpeaking: !nextMuted },
    });
  };

  const toggleSelfCamera = () => {
    const nextCam = !selfUser.isCameraOn;
    if (localStream) {
      localStream.getVideoTracks().forEach((t) => {
        t.enabled = nextCam;
      });
    }
    setParticipants((prev) =>
      prev.map((p) => (p.id === clientId ? { ...p, isCameraOn: nextCam } : p))
    );
    sendWs({
      type: 'participant:update',
      patch: { isCameraOn: nextCam },
    });
  };

  const toggleSelfHand = () => {
    const nextHand = !selfUser.isHandRaised;
    setParticipants((prev) =>
      prev.map((p) => (p.id === clientId ? { ...p, isHandRaised: nextHand } : p))
    );
    sendWs({
      type: 'participant:update',
      patch: { isHandRaised: nextHand },
    });
  };

  const handleMuteAllStudents = () => {
    setParticipants((prev) =>
      prev.map((p) => (p.role === 'Student' ? { ...p, isMuted: true, isSpeaking: false } : p))
    );
    sendWs({ type: 'instructor:mute-all' });
  };

  const handleLowerAllHands = () => {
    setParticipants((prev) => prev.map((p) => ({ ...p, isHandRaised: false })));
    sendWs({ type: 'instructor:lower-hands' });
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const created = createChatMessage({
      senderName: selfUser.name,
      senderRole: selfUser.role,
      text: chatInput,
      isSelf: true,
    });
    if (!created) return;
    seenMessageIdsRef.current.add(created.id);
    const withSender: ChatMessage = { ...created, senderId: clientId };
    setMessages((prev) => [...prev, withSender]);
    setChatInput('');
    sendWs({
      type: 'chat:send',
      id: created.id,
      text: created.text,
    });
  };

  const handleVote = (optionId: string) => {
    setPoll((prev) => {
      if (prev.votedOptionId === optionId) return prev;
      const previousChoice = prev.votedOptionId;
      return {
        ...prev,
        votedOptionId: optionId,
        options: prev.options.map((opt) => {
          if (opt.id === optionId) return { ...opt, votes: opt.votes + 1 };
          if (opt.id === previousChoice) return { ...opt, votes: Math.max(0, opt.votes - 1) };
          return opt;
        }),
      };
    });
    sendWs({ type: 'poll:vote', optionId });
  };

  const handleCreatePoll = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      newPollQuestion.trim().length < 4 ||
      !newPollOptionA.trim() ||
      !newPollOptionB.trim()
    ) {
      setPollError('Enter a question and at least two answer choices.');
      return;
    }
    setPollError('');
    const nextPoll: ClassPoll = {
      id: `poll-${Date.now()}`,
      question: newPollQuestion.trim(),
      options: [
        { id: 'opt-1', label: newPollOptionA.trim(), votes: 0 },
        { id: 'opt-2', label: newPollOptionB.trim(), votes: 0 },
      ],
      votedOptionId: null,
    };
    setPoll(nextPoll);
    sendWs({
      type: 'poll:create',
      question: nextPoll.question,
      options: nextPoll.options,
    });
    setNewPollQuestion('');
    setNewPollOptionA('');
    setNewPollOptionB('');
    setCreatingPoll(false);
  };

  const handleAddStroke = (stroke: WhiteboardStroke) => {
    setStrokes((prev) => [...prev, stroke]);
    sendWs({ type: 'whiteboard:stroke', stroke });
  };

  const handleUndoStroke = () => {
    setStrokes((prev) => prev.slice(0, -1));
    sendWs({ type: 'whiteboard:undo' });
  };

  const handleClearStrokes = () => {
    setStrokes([]);
    sendWs({ type: 'whiteboard:clear' });
  };

  const triggerReaction = (emoji: string) => {
    const id = `react-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const leftPercent = 20 + Math.floor(Math.random() * 60);
    setReactionMenuOpen(false);
    setReactions((prev) => [...prev, { id, emoji, senderName: selfUser.name, leftPercent }]);
    sendWs({ type: 'reaction:send', id, emoji, leftPercent });
    window.setTimeout(() => {
      setReactions((prev) => prev.filter((r) => r.id !== id));
    }, 2100);
  };

  const handleCopyInvite = () => {
    const inviteUrl = buildInviteUrl(window.location.origin, session.code);
    navigator.clipboard?.writeText(inviteUrl).catch(() => {});
    setCopiedInvite(true);
    window.setTimeout(() => setCopiedInvite(false), 2000);
  };

  const openPanelTab = (tab: SidePanelTab) => {
    if (sidePanelOpen && activeTab === tab) {
      setSidePanelOpen(false);
    } else {
      setActiveTab(tab);
      setSidePanelOpen(true);
      if (tab === 'chat') {
        setUnreadCount(0);
      }
    }
  };

  const handleLeave = () => {
    voiceProcessorRef.current?.stop();
    voiceProcessorRef.current = null;
    processedAudioTrackRef.current = null;
    cleanupScreenResources();
    if (localScreenStreamRef.current) {
      localScreenStreamRef.current.getTracks().forEach((t) => t.stop());
    }
    if (localStream) {
      localStream.getTracks().forEach((t) => t.stop());
    }
    wsRef.current?.close();
    onLeave();
  };

  return (
    <div
      data-testid="live-classroom"
      className="royal-room-canvas flex h-screen flex-col overflow-hidden text-white"
    >
      {/* Top Classroom Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/15 bg-[#091645]/90 px-4 py-3 backdrop-blur-md sm:px-6">
        <div className="min-w-0 flex items-center gap-3">
          <span className="font-display text-lg font-extrabold tracking-tight text-[#FFD426] shrink-0">
            BrightHall
          </span>
          <span aria-hidden="true" className="text-white/30">
            /
          </span>
          <div className="min-w-0">
            <h1 className="truncate font-display text-sm font-extrabold text-white sm:text-base">
              {session.title}
            </h1>
            <p className="text-xs font-medium text-blue-200 tabular-nums">
              {session.code} · {participants.length}{' '}
              {participants.length === 1 ? 'participant' : 'participants'} ·{' '}
              <span data-testid="class-timer">{formatDuration(elapsedSeconds)}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* Owner-Only Teacher / Student Profile Switcher */}
          {canSwitchProfiles ? (
            <div
              role="group"
              aria-label="Switch live profile between Lead Instructor and Seminar Student"
              className="flex items-center gap-1 rounded-full border-2 border-[#0B0F1A] bg-[#0F2670] p-1"
            >
              <button
                type="button"
                data-testid="classroom-role-teacher"
                onClick={() => handleSwitchRole('Instructor')}
                className={`rounded-full px-3 py-1 text-[11px] sm:text-xs font-extrabold whitespace-nowrap cursor-pointer transition-colors ${
                  selfUser.role === 'Instructor'
                    ? 'bg-[#FFD426] text-[#0B0F1A]'
                    : 'text-blue-100 hover:text-white'
                }`}
              >
                {PROFILE_PRESETS.Instructor.name} · {PROFILE_PRESETS.Instructor.label}
              </button>
              <button
                type="button"
                data-testid="classroom-role-student"
                onClick={() => handleSwitchRole('Student')}
                className={`rounded-full px-3 py-1 text-[11px] sm:text-xs font-extrabold whitespace-nowrap cursor-pointer transition-colors ${
                  selfUser.role === 'Student'
                    ? 'bg-[#FFD426] text-[#0B0F1A]'
                    : 'text-blue-100 hover:text-white'
                }`}
              >
                {PROFILE_PRESETS.Student.name} · {PROFILE_PRESETS.Student.label}
              </button>
            </div>
          ) : (
            <div
              data-testid="classroom-locked-profile"
              className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-[#0F2670] px-3 py-1.5 text-[11px] sm:text-xs font-extrabold text-white"
              title="Profile switching is restricted to the authorized owner"
            >
              <Lock className="h-3.5 w-3.5 text-[#FFD426]" aria-hidden="true" />
              <span>
                {selfUser.name} · {selfUser.role === 'Instructor' ? 'Teacher' : 'Student'}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={handleCopyInvite}
            aria-label={`Copy invite link for ${session.code}`}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-white px-3.5 py-1.5 text-xs font-bold text-[#0B0F1A] hover:bg-blue-50 cursor-pointer"
          >
            {copiedInvite ? (
              <Check className="h-3.5 w-3.5 text-emerald-700" />
            ) : (
              <Link2 className="h-3.5 w-3.5" />
            )}
            {copiedInvite ? 'Invite Copied' : 'Copy Invite'}
          </button>

          {/* Layout Mode Switcher */}
          <div
            role="group"
            aria-label="Classroom view layout"
            className="flex items-center gap-1 rounded-full border-2 border-[#0B0F1A] bg-[#0F2670] p-1"
          >
            <button
              type="button"
              aria-label="Gallery view"
              onClick={() => setLayout('gallery')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold cursor-pointer transition-colors ${
                layout === 'gallery' ? 'bg-[#FFD426] text-[#0B0F1A]' : 'text-blue-100 hover:text-white'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Gallery</span>
            </button>
            <button
              type="button"
              aria-label="Speaker view"
              onClick={() => setLayout('speaker')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold cursor-pointer transition-colors ${
                layout === 'speaker' ? 'bg-[#FFD426] text-[#0B0F1A]' : 'text-blue-100 hover:text-white'
              }`}
            >
              <UserSquare2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Speaker</span>
            </button>
            <button
              type="button"
              aria-label="Whiteboard view"
              onClick={() => setLayout('whiteboard')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold cursor-pointer transition-colors ${
                layout === 'whiteboard' ? 'bg-[#FFD426] text-[#0B0F1A]' : 'text-blue-100 hover:text-white'
              }`}
            >
              <PenTool className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Whiteboard</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleLeave}
            className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-[#EF4444] px-4 py-2 text-xs font-extrabold text-white transition-colors hover:bg-[#DC2626] cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Leave Class
          </button>
        </div>
      </header>

      {/* Main Stage + Collapsible Side Drawer */}
      <div className="relative flex flex-1 overflow-hidden p-3 sm:p-4 gap-4">
        {/* Status Toast Notice */}
        {notice && (
          <div
            role="status"
            className="yellow-card absolute top-4 left-1/2 z-40 -translate-x-1/2 rounded-full px-5 py-2 text-xs font-extrabold text-[#0B0F1A]"
          >
            {notice}
          </div>
        )}

        {/* Live Admin Announcement Banner */}
        {liveAnnouncementBanner && (
          <div
            role="region"
            aria-label="Live announcement"
            className="yellow-card absolute top-14 left-1/2 z-30 flex w-[92%] max-w-xl -translate-x-1/2 items-center justify-between gap-3 rounded-2xl px-4 py-2.5 text-[#0B0F1A]"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <Megaphone className="h-4 w-4 shrink-0 text-[#173BA8]" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate text-xs font-extrabold">
                  {liveAnnouncementBanner.priority} · {liveAnnouncementBanner.title}
                </p>
                <p className="truncate text-xs font-medium text-[#1E293B]">
                  {liveAnnouncementBanner.message}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLiveAnnouncementBanner(null)}
              aria-label="Dismiss announcement"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#0B0F1A] bg-white text-[#0B0F1A] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Floating Reactions Overlay */}
        <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
          {reactions.map((reaction) => (
            <div
              key={reaction.id}
              style={{ left: `${reaction.leftPercent}%`, bottom: '90px' }}
              className="animate-float-reaction absolute flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-[#FFD426] px-3 py-1.5 text-sm font-bold text-[#0B0F1A] shadow-xl"
            >
              <span className="text-lg">{reaction.emoji}</span>
              <span className="text-xs">{reaction.senderName}</span>
            </div>
          ))}
        </div>

        {/* Stage Content */}
        <main className="flex-1 overflow-y-auto pr-1">
          {/* Active Screen Share Spotlight (overrides Gallery/Speaker when an instructor shares screen, unless Whiteboard is explicitly chosen) */}
          {activeScreenStream && layout !== 'whiteboard' ? (
            <div
              data-testid="screen-share-stage"
              className="mx-auto flex h-full max-w-6xl flex-col gap-4 lg:flex-row"
            >
              <div className="flex flex-1 flex-col overflow-hidden rounded-3xl border-2 border-[#FFD426] bg-[#081542] glow-speaker">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#0B0F1A] bg-[#FFD426] px-4 py-2 text-[#0B0F1A]">
                  <div className="flex items-center gap-2 text-xs font-extrabold">
                    <MonitorUp className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {isLocalScreenSharing
                        ? screenShareSource === 'presentation'
                          ? 'You are presenting live slides'
                          : screenShareSource === 'video'
                          ? 'You are sharing a lesson video'
                          : 'You are sharing your screen'
                        : `${screenSharer?.name ?? 'Instructor'} is sharing their screen`}
                    </span>
                  </div>
                  {isLocalScreenSharing && (
                    <div className="flex items-center gap-2">
                      {screenShareSource === 'presentation' && (
                        <button
                          type="button"
                          data-testid="edit-live-slide-btn"
                          onClick={() => setScreenStudioOpen(true)}
                          className="rounded-full border-2 border-[#0B0F1A] bg-white px-3.5 py-1 text-xs font-extrabold text-[#0B0F1A] hover:bg-blue-50 cursor-pointer"
                        >
                          Edit Slide
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={stopScreenShare}
                        className="rounded-full border-2 border-[#0B0F1A] bg-[#EF4444] px-3.5 py-1 text-xs font-extrabold text-white hover:bg-[#DC2626] cursor-pointer"
                      >
                        Stop Sharing
                      </button>
                    </div>
                  )}
                </div>

                <div className="relative flex min-h-[280px] flex-1 bg-black items-center justify-center">
                  <video
                    ref={screenVideoRef}
                    data-testid="screen-share-video"
                    autoPlay
                    muted={isLocalScreenSharing}
                    playsInline
                    className="h-full w-full object-contain"
                  />
                </div>
              </div>

              <div className="flex gap-3 overflow-x-auto lg:w-64 lg:flex-col lg:overflow-y-auto">
                {sortedParticipants.map((participant) => (
                  <VideoTile
                    key={participant.id}
                    participant={participant}
                    localStream={participant.isSelf ? localStream : null}
                    remoteStream={!participant.isSelf ? remoteStreams[participant.id] ?? null : null}
                    compact
                  />
                ))}
              </div>
            </div>
          ) : layout === 'gallery' ? (
            <div className="mx-auto flex max-w-6xl flex-col gap-4">
              {participants.length === 1 && (
                <div className="yellow-card flex flex-col items-start justify-between gap-3 rounded-3xl p-4 sm:flex-row sm:items-center sm:px-6">
                  <div>
                    <p className="font-display text-base font-extrabold text-[#0B0F1A]">
                      Classroom is live — invite participants to join
                    </p>
                    <p className="text-xs font-semibold text-[#1E293B]">
                      Share code <span className="font-mono font-bold">{session.code}</span> or copy the direct room link.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#1E40AF] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copiedInvite ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedInvite ? 'Link Copied' : 'Copy Invite Link'}
                  </button>
                </div>
              )}

              <div
                className={`grid gap-4 ${
                  sortedParticipants.length === 1
                    ? 'mx-auto w-full max-w-2xl grid-cols-1'
                    : sortedParticipants.length === 2
                    ? 'grid-cols-1 sm:grid-cols-2'
                    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                }`}
              >
                {sortedParticipants.map((participant) => (
                  <VideoTile
                    key={participant.id}
                    participant={participant}
                    localStream={participant.isSelf ? localStream : null}
                    remoteStream={!participant.isSelf ? remoteStreams[participant.id] ?? null : null}
                  />
                ))}
              </div>
            </div>
          ) : layout === 'speaker' ? (
            <div className="mx-auto flex h-full max-w-5xl flex-col gap-4">
              <div className="flex-1 min-h-[260px]">
                <VideoTile
                  participant={featuredSpeaker}
                  localStream={featuredSpeaker.isSelf ? localStream : null}
                  remoteStream={!featuredSpeaker.isSelf ? remoteStreams[featuredSpeaker.id] ?? null : null}
                  featured
                />
              </div>
              {sortedParticipants.length > 1 && (
                <div className="flex gap-3 overflow-x-auto pb-1">
                  {sortedParticipants
                    .filter((p) => p.id !== featuredSpeaker.id)
                    .map((participant) => (
                      <VideoTile
                        key={participant.id}
                        participant={participant}
                        localStream={participant.isSelf ? localStream : null}
                        remoteStream={!participant.isSelf ? remoteStreams[participant.id] ?? null : null}
                        compact
                      />
                    ))}
                </div>
              )}
            </div>
          ) : (
            <div className="mx-auto flex h-full max-w-6xl flex-col gap-4 lg:flex-row">
              <div className="min-h-[380px] flex-1">
                <WhiteboardCanvas
                  strokes={strokes}
                  onAddStroke={handleAddStroke}
                  onUndo={handleUndoStroke}
                  onClear={handleClearStrokes}
                />
              </div>
              <div className="flex gap-3 overflow-x-auto lg:w-64 lg:flex-col lg:overflow-y-auto">
                {sortedParticipants.slice(0, 3).map((participant) => (
                  <VideoTile
                    key={participant.id}
                    participant={participant}
                    localStream={participant.isSelf ? localStream : null}
                    remoteStream={!participant.isSelf ? remoteStreams[participant.id] ?? null : null}
                    compact
                  />
                ))}
              </div>
            </div>
          )}
        </main>

        {/* Right Side Panel (Rounded Yellow Card with Black Outline) */}
        {sidePanelOpen && (
          <aside
            aria-label="Classroom collaboration panel"
            className="yellow-card fixed inset-x-3 top-16 bottom-20 z-30 flex flex-col overflow-hidden rounded-3xl lg:static lg:inset-auto lg:w-96 lg:shrink-0"
          >
            <div className="flex items-center justify-between gap-2 border-b-2 border-[#0B0F1A] px-3 py-2.5">
              <div className="flex items-center gap-1.5" role="tablist" aria-label="Classroom tools">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'chat'}
                  onClick={() => {
                    setActiveTab('chat');
                    setUnreadCount(0);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] px-3.5 py-1.5 text-xs font-extrabold cursor-pointer transition-colors ${
                    activeTab === 'chat' ? 'bg-[#1D4ED8] text-white' : 'bg-white text-[#0B0F1A]'
                  }`}
                >
                  <span>Chat</span>
                  {unreadCount > 0 && activeTab !== 'chat' && (
                    <span
                      data-testid="tab-unread-chat-badge"
                      aria-label={`${unreadCount} unread messages`}
                      className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-[#EF4444] px-1.5 py-0.5 text-[10px] font-extrabold text-white tabular-nums"
                    >
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'people'}
                  onClick={() => setActiveTab('people')}
                  className={`rounded-full border-2 border-[#0B0F1A] px-3.5 py-1.5 text-xs font-extrabold tabular-nums cursor-pointer transition-colors ${
                    activeTab === 'people' ? 'bg-[#1D4ED8] text-white' : 'bg-white text-[#0B0F1A]'
                  }`}
                >
                  People ({participants.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'poll'}
                  onClick={() => setActiveTab('poll')}
                  className={`rounded-full border-2 border-[#0B0F1A] px-3.5 py-1.5 text-xs font-extrabold cursor-pointer transition-colors ${
                    activeTab === 'poll' ? 'bg-[#1D4ED8] text-white' : 'bg-white text-[#0B0F1A]'
                  }`}
                >
                  Poll
                </button>
              </div>

              <button
                type="button"
                onClick={() => setSidePanelOpen(false)}
                aria-label="Close side panel"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#0B0F1A] bg-white text-[#0B0F1A] hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {activeTab === 'chat' && (
              <div data-testid="chat-sidebar" className="flex flex-1 flex-col overflow-hidden bg-white">
                <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2 text-xs font-bold text-slate-600">
                  <span>Live Class Messaging</span>
                  <span className="tabular-nums">
                    {messages.length} {messages.length === 1 ? 'message' : 'messages'}
                  </span>
                </div>
                <div className="flex-1 space-y-3 overflow-y-auto p-4">
                  {messages.length === 0 ? (
                    <div className="rounded-2xl border-2 border-dashed border-slate-300 p-6 text-center">
                      <p className="font-display text-sm font-bold text-[#0B0F1A]">
                        No messages yet
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Messages sent here sync live with everyone in this room.
                      </p>
                    </div>
                  ) : (
                    messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`rounded-2xl border-2 border-[#0B0F1A] p-3 ${
                          msg.isSelf ? 'bg-[#EFF6FF]' : 'bg-[#FFFDF2]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-extrabold text-[#0B0F1A]">
                            {msg.senderName}
                            {msg.senderRole === 'Instructor' ? ' · Instructor' : ''}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                            {msg.timestamp}
                          </span>
                        </div>
                        <p className="mt-1 text-sm leading-snug text-[#1E293B]">{msg.text}</p>
                      </div>
                    ))
                  )}
                  <div ref={chatEndRef} />
                </div>

                <form
                  onSubmit={handleSendChat}
                  className="flex items-center gap-2 border-t-2 border-[#0B0F1A] bg-[#FFD426] p-3"
                >
                  <label htmlFor="class-chat-input" className="sr-only">
                    Message the class
                  </label>
                  <input
                    id="class-chat-input"
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Ask a question or share notes..."
                    className="flex-1 rounded-full border-2 border-[#0B0F1A] bg-white px-4 py-2 text-sm font-medium text-[#0B0F1A] placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                  />
                  <button
                    type="submit"
                    aria-label="Send chat message"
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] text-white hover:bg-[#1E40AF] cursor-pointer"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </form>
              </div>
            )}

            {activeTab === 'people' && (
              <div className="flex flex-1 flex-col overflow-hidden bg-white">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
                  <span className="text-xs font-bold text-slate-600 tabular-nums">
                    {raisedHandsCount} hand{raisedHandsCount === 1 ? '' : 's'} raised
                  </span>
                  {isInstructor && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleLowerAllHands}
                        className="rounded-full border border-[#0B0F1A] bg-slate-100 px-3 py-1 text-xs font-bold text-[#0B0F1A] hover:bg-slate-200 cursor-pointer"
                      >
                        Lower Hands
                      </button>
                      <button
                        type="button"
                        onClick={handleMuteAllStudents}
                        className="rounded-full border border-[#0B0F1A] bg-[#FFD426] px-3 py-1 text-xs font-bold text-[#0B0F1A] hover:bg-[#ffe055] cursor-pointer"
                      >
                        Mute Students
                      </button>
                    </div>
                  )}
                </div>

                <ul className="flex-1 divide-y divide-slate-200 overflow-y-auto px-4">
                  {sortedParticipants.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-[#0B0F1A] bg-[#FFD426] font-display text-xs font-extrabold text-[#0B0F1A]">
                          {p.initials}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[#0B0F1A]">
                            {p.name}
                            {p.isSelf ? ' (You)' : ''}
                          </p>
                          <p className="text-xs font-medium text-slate-500">
                            {p.role}
                            {p.isScreenSharing ? ' · Sharing screen' : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {p.isHandRaised && (
                          <span
                            title="Hand raised"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#0B0F1A] bg-[#FFD426] text-[#0B0F1A]"
                          >
                            <Hand className="h-3.5 w-3.5" aria-label="Hand raised" />
                          </span>
                        )}
                        <span
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#0B0F1A] ${
                            p.isMuted ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-[#1D4ED8]'
                          }`}
                        >
                          {p.isMuted ? (
                            <MicOff className="h-3.5 w-3.5" aria-label="Muted" />
                          ) : (
                            <Mic className="h-3.5 w-3.5" aria-label="Unmuted" />
                          )}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {activeTab === 'poll' && (
              <div className="flex flex-1 flex-col justify-between overflow-y-auto bg-white p-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#173BA8]">
                      Live Class Poll
                    </span>
                    <button
                      type="button"
                      onClick={() => setCreatingPoll((prev) => !prev)}
                      className="inline-flex items-center gap-1 rounded-full border-2 border-[#0B0F1A] bg-[#FFD426] px-3 py-1 text-xs font-bold text-[#0B0F1A] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {creatingPoll ? 'Back to Poll' : 'New Poll'}
                    </button>
                  </div>

                  {creatingPoll ? (
                    <form onSubmit={handleCreatePoll} className="mt-4 space-y-3">
                      <div>
                        <label htmlFor="new-poll-q" className="block text-xs font-bold text-[#0B0F1A]">
                          Question
                        </label>
                        <input
                          id="new-poll-q"
                          type="text"
                          value={newPollQuestion}
                          onChange={(e) => setNewPollQuestion(e.target.value)}
                          placeholder="e.g. Ready for the 5-min quiz?"
                          className="mt-1 w-full rounded-xl border-2 border-[#0B0F1A] px-3 py-2 text-sm font-medium text-[#0B0F1A]"
                        />
                      </div>
                      <div>
                        <label htmlFor="new-poll-a" className="block text-xs font-bold text-[#0B0F1A]">
                          Choice A
                        </label>
                        <input
                          id="new-poll-a"
                          type="text"
                          value={newPollOptionA}
                          onChange={(e) => setNewPollOptionA(e.target.value)}
                          placeholder="Yes, launch now"
                          className="mt-1 w-full rounded-xl border-2 border-[#0B0F1A] px-3 py-2 text-sm font-medium text-[#0B0F1A]"
                        />
                      </div>
                      <div>
                        <label htmlFor="new-poll-b" className="block text-xs font-bold text-[#0B0F1A]">
                          Choice B
                        </label>
                        <input
                          id="new-poll-b"
                          type="text"
                          value={newPollOptionB}
                          onChange={(e) => setNewPollOptionB(e.target.value)}
                          placeholder="Review one more example first"
                          className="mt-1 w-full rounded-xl border-2 border-[#0B0F1A] px-3 py-2 text-sm font-medium text-[#0B0F1A]"
                        />
                      </div>
                      {pollError && (
                        <p role="alert" className="text-xs font-bold text-red-700">
                          {pollError}
                        </p>
                      )}
                      <button
                        type="submit"
                        className="w-full rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] py-2.5 text-xs font-extrabold text-white hover:bg-[#1E40AF] cursor-pointer"
                      >
                        Launch Poll
                      </button>
                    </form>
                  ) : (
                    <>
                      <h2 className="mt-3 font-display text-lg font-extrabold text-[#0B0F1A]">
                        {poll.question}
                      </h2>
                      <p className="mt-1 text-xs font-semibold text-slate-500 tabular-nums">
                        {pollSummary.totalVotes} total {pollSummary.totalVotes === 1 ? 'vote' : 'votes'}
                      </p>

                      <div className="mt-4 space-y-2.5">
                        {pollSummary.results.map((opt) => {
                          const isChosen = poll.votedOptionId === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => handleVote(opt.id)}
                              className={`relative w-full overflow-hidden rounded-2xl border-2 border-[#0B0F1A] p-3 text-left cursor-pointer transition-colors ${
                                isChosen ? 'bg-[#FFF9D6]' : 'bg-white hover:bg-slate-50'
                              }`}
                            >
                              <div
                                className="absolute inset-y-0 left-0 bg-[#FFD426]/45 transition-all duration-300"
                                style={{ width: `${opt.percentage}%` }}
                              />
                              <div className="relative flex items-center justify-between gap-2">
                                <span className="text-sm font-bold text-[#0B0F1A]">{opt.label}</span>
                                <span className="font-mono text-xs font-extrabold text-[#173BA8] tabular-nums shrink-0">
                                  {opt.percentage}% ({opt.votes})
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Bottom Meeting Control Dock (Pill-Shaped Buttons) */}
      <footer className="border-t border-white/15 bg-[#091645]/95 px-3 py-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={toggleSelfMute}
            aria-pressed={!selfUser.isMuted}
            className={`inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] px-3.5 py-2 text-xs font-extrabold cursor-pointer transition-colors whitespace-nowrap ${
              selfUser.isMuted
                ? 'bg-[#EF4444] text-white hover:bg-[#DC2626]'
                : 'bg-white text-[#0B0F1A] hover:bg-blue-50'
            }`}
          >
            {selfUser.isMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            <span>{selfUser.isMuted ? 'Unmute' : 'Mute'}</span>
          </button>

          <button
            type="button"
            onClick={toggleSelfCamera}
            aria-pressed={selfUser.isCameraOn}
            className={`inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] px-3.5 py-2 text-xs font-extrabold cursor-pointer transition-colors whitespace-nowrap ${
              !selfUser.isCameraOn
                ? 'bg-[#EF4444] text-white hover:bg-[#DC2626]'
                : 'bg-white text-[#0B0F1A] hover:bg-blue-50'
            }`}
          >
            {selfUser.isCameraOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
            <span>{selfUser.isCameraOn ? 'Stop Video' : 'Start Video'}</span>
          </button>

          {/* Screen-Sharing Toggle (getDisplayMedia) */}
          {canUserShareScreen(selfUser.role) && (
            <button
              type="button"
              onClick={toggleScreenShare}
              aria-pressed={isLocalScreenSharing}
              className={`inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] px-3.5 py-2 text-xs font-extrabold cursor-pointer transition-colors whitespace-nowrap ${
                isLocalScreenSharing
                  ? 'bg-[#FFD426] text-[#0B0F1A]'
                  : 'bg-[#1D4ED8] text-white hover:bg-[#2563EB]'
              }`}
            >
              {isLocalScreenSharing ? (
                <MonitorOff className="h-4 w-4" />
              ) : (
                <MonitorUp className="h-4 w-4" />
              )}
              <span>{isLocalScreenSharing ? 'Stop Sharing' : 'Share Screen'}</span>
            </button>
          )}

          {/* Teacher Girl Voice Changer Control */}
          {isInstructor && (
            <div className="relative">
              <button
                type="button"
                data-testid="voice-changer-button"
                onClick={() => setVoiceMenuOpen((prev) => !prev)}
                aria-expanded={voiceMenuOpen}
                className={`inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] px-3.5 py-2 text-xs font-extrabold cursor-pointer transition-colors whitespace-nowrap ${
                  voicePreset !== 'off'
                    ? 'bg-[#FFD426] text-[#0B0F1A]'
                    : 'bg-[#1D4ED8] text-white hover:bg-[#2563EB]'
                }`}
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>
                  {voicePreset === 'off'
                    ? 'Girl Voice'
                    : `Voice: ${
                        VOICE_PRESETS.find((p) => p.id === voicePreset)?.label ?? 'Girl'
                      }`}
                </span>
              </button>

              {voiceMenuOpen && (
                <div
                  role="dialog"
                  aria-label="Teacher Girl Voice Changer"
                  data-testid="voice-changer-popover"
                  className="yellow-card absolute bottom-14 left-1/2 z-50 w-72 -translate-x-1/2 rounded-3xl p-4 text-[#0B0F1A] shadow-2xl"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Sparkles className="h-4 w-4 text-[#173BA8]" aria-hidden="true" />
                      <h3 className="font-display text-sm font-extrabold">
                        Teacher Girl Voice Changer
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setVoiceMenuOpen(false)}
                      aria-label="Close voice changer"
                      className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[#0B0F1A] bg-white text-[#0B0F1A] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <p className="mt-1 text-[11px] font-medium text-[#1E293B]">
                    Shifts pitch and vocal brightness in real time for your live mic stream.
                  </p>

                  <div className="mt-3 grid grid-cols-2 gap-1.5">
                    {VOICE_PRESETS.map((preset) => {
                      const active = voicePreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          data-testid={`voice-preset-${preset.id}`}
                          onClick={() => applyVoicePreset(preset.id)}
                          className={`rounded-full border-2 border-[#0B0F1A] px-2.5 py-1.5 text-xs font-extrabold cursor-pointer transition-colors ${
                            active
                              ? 'bg-[#1D4ED8] text-white'
                              : 'bg-white text-[#0B0F1A] hover:bg-blue-50'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-3">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <label htmlFor="girl-voice-pitch">Pitch Lift</label>
                      <span className="font-mono tabular-nums text-[#173BA8]">
                        +{voiceSemitones.toFixed(1)} st
                      </span>
                    </div>
                    <input
                      id="girl-voice-pitch"
                      type="range"
                      min={0}
                      max={9}
                      step={0.5}
                      value={voiceSemitones}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        const nextId: VoicePresetId =
                          val < 0.2 ? 'off' : voicePreset === 'off' ? 'soft-girl' : voicePreset;
                        applyVoicePreset(nextId, val, voiceMonitor);
                      }}
                      className="mt-1 w-full accent-[#1D4ED8] cursor-pointer"
                    />
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#0B0F1A]/15 pt-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        const nextMon = !voiceMonitor;
                        applyVoicePreset(voicePreset, voiceSemitones, nextMon);
                      }}
                      className={`rounded-full border-2 border-[#0B0F1A] px-3 py-1 text-[11px] font-extrabold cursor-pointer ${
                        voiceMonitor ? 'bg-[#1D4ED8] text-white' : 'bg-white text-[#0B0F1A]'
                      }`}
                    >
                      {voiceMonitor ? 'Hear Myself: On' : 'Hear Myself: Off'}
                    </button>
                    <span className="text-[11px] font-bold text-[#173BA8]">
                      {localStream && localStream.getAudioTracks().length > 0
                        ? voicePreset === 'off'
                          ? 'Bypass'
                          : 'Live on Mic'
                        : voicePreset === 'off'
                        ? 'Ready'
                        : 'Armed'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setLayout((prev) => (prev === 'whiteboard' ? 'gallery' : 'whiteboard'))}
            aria-pressed={layout === 'whiteboard'}
            className={`inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] px-3.5 py-2 text-xs font-extrabold cursor-pointer transition-colors whitespace-nowrap ${
              layout === 'whiteboard'
                ? 'bg-[#FFD426] text-[#0B0F1A]'
                : 'bg-[#1D4ED8] text-white hover:bg-[#2563EB]'
            }`}
          >
            <PenTool className="h-4 w-4" />
            <span>Whiteboard</span>
          </button>

          <button
            type="button"
            onClick={toggleSelfHand}
            aria-pressed={selfUser.isHandRaised}
            className={`inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] px-3.5 py-2 text-xs font-extrabold cursor-pointer transition-colors whitespace-nowrap ${
              selfUser.isHandRaised
                ? 'bg-[#FFD426] text-[#0B0F1A]'
                : 'bg-[#1D4ED8] text-white hover:bg-[#2563EB]'
            }`}
          >
            <Hand className="h-4 w-4" />
            <span>{selfUser.isHandRaised ? 'Lower Hand' : 'Raise Hand'}</span>
          </button>

          {/* Reactions Picker */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setReactionMenuOpen((prev) => !prev)}
              aria-expanded={reactionMenuOpen}
              className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] px-3.5 py-2 text-xs font-extrabold text-white hover:bg-[#2563EB] cursor-pointer whitespace-nowrap"
            >
              <Smile className="h-4 w-4" />
              <span>React</span>
            </button>

            {reactionMenuOpen && (
              <div
                role="menu"
                aria-label="Send class reaction"
                className="absolute bottom-14 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-[#FFD426] p-1.5 shadow-2xl"
              >
                {REACTION_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => triggerReaction(emoji)}
                    aria-label={`React with ${emoji}`}
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-lg transition-transform hover:scale-110 cursor-pointer border border-[#0B0F1A]"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            data-testid="dock-chat-button"
            onClick={() => openPanelTab('chat')}
            aria-pressed={sidePanelOpen && activeTab === 'chat'}
            className={`relative inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] px-3.5 py-2 text-xs font-extrabold cursor-pointer transition-colors whitespace-nowrap ${
              sidePanelOpen && activeTab === 'chat'
                ? 'bg-[#FFD426] text-[#0B0F1A]'
                : 'bg-[#1D4ED8] text-white hover:bg-[#2563EB]'
            }`}
          >
            <MessageSquare className="h-4 w-4" />
            <span>Chat</span>
            {unreadCount > 0 && (
              <span
                data-testid="unread-chat-badge"
                aria-label={`${unreadCount} unread messages`}
                className="inline-flex min-w-[20px] items-center justify-center rounded-full border border-[#0B0F1A] bg-[#EF4444] px-1.5 py-0.5 text-[10px] font-extrabold text-white tabular-nums"
              >
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => openPanelTab('people')}
            aria-pressed={sidePanelOpen && activeTab === 'people'}
            className={`inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] px-3.5 py-2 text-xs font-extrabold cursor-pointer transition-colors whitespace-nowrap ${
              sidePanelOpen && activeTab === 'people'
                ? 'bg-[#FFD426] text-[#0B0F1A]'
                : 'bg-[#1D4ED8] text-white hover:bg-[#2563EB]'
            }`}
          >
            <Users className="h-4 w-4" />
            <span>People ({participants.length})</span>
          </button>

          <button
            type="button"
            onClick={() => openPanelTab('poll')}
            aria-pressed={sidePanelOpen && activeTab === 'poll'}
            className={`inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] px-3.5 py-2 text-xs font-extrabold cursor-pointer transition-colors whitespace-nowrap ${
              sidePanelOpen && activeTab === 'poll'
                ? 'bg-[#FFD426] text-[#0B0F1A]'
                : 'bg-[#1D4ED8] text-white hover:bg-[#2563EB]'
            }`}
          >
            <BarChart3 className="h-4 w-4" />
            <span>Poll</span>
          </button>
        </div>
      </footer>

      {/* Presentation & Screen Share Studio Modal (fixes system/iframe getDisplayMedia blocks) */}
      {screenStudioOpen && canUserShareScreen(selfUser.role) && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="screen-studio-title"
          data-testid="screen-share-studio-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#060E2B]/80 p-4 backdrop-blur-sm"
        >
          <div className="yellow-card relative w-full max-w-xl rounded-3xl p-6 text-[#0B0F1A]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] text-white">
                  <Presentation className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 id="screen-studio-title" className="font-display text-lg font-extrabold">
                    Presentation & Screen Share Studio
                  </h2>
                  <p className="text-xs font-semibold text-[#1E293B]">
                    Broadcast live lesson slides, media, or retry system screen capture.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setScreenStudioOpen(false)}
                aria-label="Close presentation studio"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#0B0F1A] bg-white text-[#0B0F1A] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {screenStudioReason && (
              <div className="mt-4 rounded-2xl border-2 border-[#0B0F1A] bg-white px-4 py-3 text-xs font-semibold text-[#1E293B]">
                {screenStudioReason}
              </div>
            )}

            <div className="mt-4 space-y-3 rounded-2xl border-2 border-[#0B0F1A] bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#173BA8]">
                  Live Slide Deck Builder
                </span>
                <div className="flex items-center gap-1">
                  {(['royal', 'gold', 'dark'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setSlideTheme(t)}
                      className={`rounded-full border border-[#0B0F1A] px-2.5 py-0.5 text-[11px] font-bold capitalize cursor-pointer ${
                        slideTheme === t
                          ? 'bg-[#1D4ED8] text-white'
                          : 'bg-slate-100 text-[#0B0F1A]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="studio-slide-title" className="block text-xs font-bold">
                  Slide Heading
                </label>
                <input
                  id="studio-slide-title"
                  type="text"
                  value={slideTitle}
                  onChange={(e) => setSlideTitle(e.target.value)}
                  className="mt-1 w-full rounded-xl border-2 border-[#0B0F1A] bg-[#FFFDF5] px-3 py-2 text-sm font-semibold text-[#0B0F1A]"
                />
              </div>

              <div>
                <label htmlFor="studio-slide-notes" className="block text-xs font-bold">
                  Lesson Points
                </label>
                <textarea
                  id="studio-slide-notes"
                  rows={3}
                  value={slideNotes}
                  onChange={(e) => setSlideNotes(e.target.value)}
                  className="mt-1 w-full rounded-xl border-2 border-[#0B0F1A] bg-[#FFFDF5] px-3 py-2 text-xs font-semibold text-[#0B0F1A]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-[#FFFDF2] px-3.5 py-1.5 text-xs font-bold text-[#0B0F1A] cursor-pointer hover:bg-[#FFF9D6]">
                  <FileImage className="h-3.5 w-3.5 text-[#173BA8]" aria-hidden="true" />
                  <span>{slideImageUrl ? 'Replace Slide Image' : 'Add Slide Image'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleSlideImageUpload}
                    className="sr-only"
                  />
                </label>

                <label className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-[#FFFDF2] px-3.5 py-1.5 text-xs font-bold text-[#0B0F1A] cursor-pointer hover:bg-[#FFF9D6]">
                  <Film className="h-3.5 w-3.5 text-[#173BA8]" aria-hidden="true" />
                  <span>Share Video File</span>
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/*"
                    onChange={handleVideoFileShare}
                    className="sr-only"
                  />
                </label>

                {slideImageUrl && (
                  <button
                    type="button"
                    onClick={() => setSlideImageUrl(null)}
                    className="rounded-full border border-[#0B0F1A] bg-red-50 px-3 py-1 text-[11px] font-bold text-red-700 cursor-pointer"
                  >
                    Remove Image
                  </button>
                )}
              </div>

              {slideMediaError && (
                <p role="alert" className="text-xs font-bold text-red-700">
                  {slideMediaError}
                </p>
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
              {typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia) && (
                <button
                  type="button"
                  onClick={() => {
                    setScreenStudioOpen(false);
                    void toggleScreenShare();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-white px-4 py-2 text-xs font-extrabold text-[#0B0F1A] hover:bg-blue-50 cursor-pointer"
                >
                  <MonitorUp className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry System Screen Picker
                </button>
              )}
              <button
                type="button"
                data-testid="start-presentation-share-btn"
                onClick={startPresentationShare}
                className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] px-5 py-2 text-xs font-extrabold text-white hover:bg-[#1E40AF] cursor-pointer"
              >
                <Presentation className="h-4 w-4" aria-hidden="true" />
                {screenShareSource === 'presentation' ? 'Update & Continue Sharing' : 'Share Live Slides Now'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

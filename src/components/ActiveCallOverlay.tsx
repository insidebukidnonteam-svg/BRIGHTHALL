import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { ActiveCallState, IncomingCallInvite } from '../types/classroom';
import { formatDuration } from '../utils/classroom';
import { ProfileAvatar } from './ProfileAvatar';

interface ActiveCallOverlayProps {
  activeCall: ActiveCallState | null;
  incomingCall: IncomingCallInvite | null;
  callDurationSeconds: number;
  isMuted: boolean;
  isCameraOn: boolean;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onAcceptIncoming: () => void;
  onDeclineIncoming: () => void;
  onEndCall: () => void;
}

export function ActiveCallOverlay({
  activeCall,
  incomingCall,
  callDurationSeconds,
  isMuted,
  isCameraOn,
  localStream,
  remoteStream,
  onToggleMute,
  onToggleCamera,
  onAcceptIncoming,
  onDeclineIncoming,
  onEndCall,
}: ActiveCallOverlayProps) {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, activeCall]);

  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream, activeCall]);

  if (incomingCall && !activeCall) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="incoming-call-title"
        data-testid="incoming-call-modal"
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#061138]/85 p-4 backdrop-blur-md"
      >
        <div className="yellow-card flex w-full max-w-sm flex-col items-center rounded-3xl p-7 text-center text-[#0B0F1A] shadow-2xl">
          <ProfileAvatar name={incomingCall.callerName} avatarUrl={incomingCall.callerAvatar} size="xl" />
          <p className="mt-4 text-xs font-extrabold uppercase tracking-wider text-[#173BA8]">
            Incoming {incomingCall.type === 'video' ? 'Video' : 'Audio'} Call
          </p>
          <h3 id="incoming-call-title" className="mt-1 font-display text-2xl font-extrabold">
            {incomingCall.callerName}
          </h3>
          <p className="mt-1 text-xs font-semibold text-slate-600">
            {incomingCall.callerRole || 'Member'} is calling you on BrightHall
          </p>

          <div className="mt-6 flex w-full items-center justify-center gap-3">
            <button
              type="button"
              data-testid="decline-incoming-call"
              onClick={onDeclineIncoming}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-[#EF4444] py-3 text-sm font-extrabold text-white hover:bg-[#DC2626] cursor-pointer"
            >
              <PhoneOff className="h-4 w-4" aria-hidden="true" />
              Decline
            </button>
            <button
              type="button"
              data-testid="accept-incoming-call"
              onClick={onAcceptIncoming}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-emerald-600 py-3 text-sm font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
            >
              <Phone className="h-4 w-4" aria-hidden="true" />
              Accept
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!activeCall) return null;

  const hasRemoteVideo = Boolean(
    remoteStream && remoteStream.getVideoTracks().some((t) => t.readyState === 'live')
  );
  const hasLocalVideo = Boolean(
    isCameraOn && localStream && localStream.getVideoTracks().some((t) => t.readyState === 'live')
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="active-call-title"
      data-testid="active-call-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#061138]/90 p-4 backdrop-blur-lg"
    >
      <div className="yellow-card relative flex w-full max-w-xl flex-col items-center rounded-3xl p-6 sm:p-8 text-center text-[#0B0F1A] shadow-2xl">
        {/* Remote Audio/Video Feed */}
        {remoteStream && (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className={
              activeCall.type === 'video' && hasRemoteVideo
                ? 'mb-4 aspect-video w-full rounded-2xl border-2 border-[#0B0F1A] bg-[#0B1C54] object-cover'
                : 'hidden'
            }
          />
        )}

        {(!hasRemoteVideo || activeCall.type === 'audio') && (
          <ProfileAvatar name={activeCall.peerName} avatarUrl={activeCall.peerAvatar} size="xl" />
        )}

        {activeCall.type === 'video' && hasLocalVideo && (
          <div className="mt-3 w-36 overflow-hidden rounded-xl border-2 border-[#0B0F1A] bg-[#0B1C54]">
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="aspect-video w-full object-cover scale-x-[-1]"
            />
          </div>
        )}

        <h3 id="active-call-title" className="mt-4 font-display text-2xl font-extrabold">
          {activeCall.peerName}
        </h3>
        <p className="mt-1 font-mono text-sm font-bold text-[#173BA8] tabular-nums">
          {activeCall.status === 'ringing'
            ? `Ringing (${activeCall.type === 'video' ? 'Video' : 'Audio'})...`
            : `${activeCall.type === 'video' ? 'Video Call' : 'Audio Call'} · ${formatDuration(
                callDurationSeconds
              )}`}
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
            className={`inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] px-4 py-2.5 text-xs font-extrabold cursor-pointer ${
              isMuted ? 'bg-[#EF4444] text-white' : 'bg-white text-[#0B0F1A] hover:bg-blue-50'
            }`}
          >
            {isMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            {isMuted ? 'Muted' : 'Mic On'}
          </button>

          {activeCall.type === 'video' && (
            <button
              type="button"
              onClick={onToggleCamera}
              aria-label={isCameraOn ? 'Turn off camera' : 'Turn on camera'}
              className={`inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] px-4 py-2.5 text-xs font-extrabold cursor-pointer ${
                !isCameraOn ? 'bg-[#EF4444] text-white' : 'bg-white text-[#0B0F1A] hover:bg-blue-50'
              }`}
            >
              {isCameraOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
              {isCameraOn ? 'Cam On' : 'Cam Off'}
            </button>
          )}

          <button
            type="button"
            data-testid="end-active-call"
            onClick={onEndCall}
            className="inline-flex items-center gap-2 rounded-full border-2 border-[#0B0F1A] bg-[#EF4444] px-6 py-2.5 text-sm font-extrabold text-white hover:bg-[#DC2626] cursor-pointer"
          >
            <PhoneOff className="h-4 w-4" aria-hidden="true" />
            End Call
          </button>
        </div>
      </div>
    </div>
  );
}

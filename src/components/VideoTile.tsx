import { Hand, Mic, MicOff, MonitorUp, VideoOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Participant } from '../types/classroom';

interface VideoTileProps {
  participant: Participant;
  localStream?: MediaStream | null;
  remoteStream?: MediaStream | null;
  compact?: boolean;
  featured?: boolean;
}

export function VideoTile({
  participant,
  localStream,
  remoteStream,
  compact = false,
  featured = false,
}: VideoTileProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [imageFailed, setImageFailed] = useState(false);

  const activeMediaStream = participant.isSelf ? localStream : remoteStream;
  const hasVideoTrack = Boolean(
    activeMediaStream && activeMediaStream.getVideoTracks().some((t) => t.readyState === 'live')
  );
  const showLiveStream = Boolean(participant.isCameraOn && activeMediaStream && hasVideoTrack);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (activeMediaStream && (showLiveStream || (!participant.isSelf && !participant.isMuted))) {
      el.srcObject = activeMediaStream;
    } else {
      el.srcObject = null;
    }
  }, [activeMediaStream, showLiveStream, participant.isSelf, participant.isMuted]);

  const showSimulatedImage = Boolean(
    participant.isCameraOn && !showLiveStream && participant.avatarUrl && !imageFailed
  );

  return (
    <div
      data-testid={`video-tile-${participant.id}`}
      className={`group relative overflow-hidden rounded-3xl border-2 transition-all duration-200 ${
        participant.isSpeaking || participant.isScreenSharing
          ? 'border-[#FFD426] glow-speaker'
          : participant.isHandRaised
          ? 'border-[#FFD426]'
          : 'border-[#0B0F1A]'
      } bg-[#0B1C54] ${
        featured
          ? 'aspect-video w-full'
          : compact
          ? 'aspect-video min-w-[180px] sm:min-w-[210px]'
          : 'aspect-[4/3] w-full'
      }`}
    >
      {/* Keep audio element active for remote peers even when camera is off */}
      {!participant.isSelf && activeMediaStream && !showLiveStream && (
        <video ref={videoRef} autoPlay playsInline className="hidden" />
      )}

      {showLiveStream ? (
        <video
          ref={videoRef}
          autoPlay
          muted={Boolean(participant.isSelf)}
          playsInline
          className={`h-full w-full object-cover ${participant.isSelf ? 'scale-x-[-1]' : ''}`}
        />
      ) : showSimulatedImage ? (
        <img
          src={participant.avatarUrl}
          alt={`${participant.name} video feed`}
          referrerPolicy="no-referrer"
          onError={() => setImageFailed(true)}
          className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.02]"
        />
      ) : (
        <div
          className="flex h-full w-full flex-col items-center justify-center gap-2.5 p-4"
          style={{
            background:
              'radial-gradient(circle at 30% 20%, rgba(255, 212, 38, 0.22), transparent 55%), linear-gradient(155deg, #102A7A 0%, #09174A 100%)',
          }}
        >
          <div
            className={`flex items-center justify-center overflow-hidden rounded-full border-2 border-[#0B0F1A] font-display font-extrabold text-[#0B0F1A] shadow-lg ${
              compact ? 'h-12 w-12 text-base' : 'h-16 w-16 text-xl sm:h-20 sm:w-20 sm:text-2xl'
            }`}
            style={{ backgroundColor: '#FFD426' }}
          >
            {participant.avatarUrl && !imageFailed ? (
              <img
                src={participant.avatarUrl}
                alt={participant.name}
                referrerPolicy="no-referrer"
                onError={() => setImageFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              participant.initials
            )}
          </div>
          {!participant.isCameraOn && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-200">
              <VideoOff className="h-3.5 w-3.5" aria-hidden="true" />
              Camera off
            </span>
          )}
        </div>
      )}

      {/* Subtle bottom gradient scrim for legible participant label */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/80 via-black/40 to-transparent" />

      {/* Hand raised or screen sharing callout */}
      {participant.isScreenSharing ? (
        <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-[#FFD426] px-2.5 py-1 text-xs font-bold text-[#0B0F1A] shadow-md">
          <MonitorUp className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Sharing screen</span>
        </div>
      ) : (
        participant.isHandRaised && (
          <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full border-2 border-[#0B0F1A] bg-[#FFD426] px-2.5 py-1 text-xs font-bold text-[#0B0F1A] shadow-md">
            <Hand className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Hand raised</span>
          </div>
        )
      )}

      {/* Active speaking audio indicator */}
      {participant.isSpeaking &&
        !participant.isMuted &&
        !(compact && (participant.isScreenSharing || participant.isHandRaised)) && (
          <div
            aria-label="Speaking"
            className="absolute top-3 right-3 flex items-center gap-1 rounded-full border-2 border-[#0B0F1A] bg-[#FFD426] px-2.5 py-1 text-[11px] font-bold text-[#0B0F1A]"
          >
            <Mic className="h-3 w-3" aria-hidden="true" />
            <span>Speaking</span>
          </div>
        )}

      {/* Bottom nameplate */}
      <div className="absolute inset-x-3 bottom-2.5 flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-1.5 text-white">
          <span className="truncate text-sm font-bold tracking-tight drop-shadow">
            {participant.name}
            {participant.isSelf ? ' (You)' : ''}
          </span>
          {participant.role === 'Instructor' && (
            <>
              <span aria-hidden="true" className="text-blue-200 text-xs">
                ·
              </span>
              <span className="text-xs font-semibold text-[#FFD426] shrink-0">
                Instructor
                {participant.voiceMode && participant.voiceMode !== 'off' ? ' · Girl Voice' : ''}
              </span>
            </>
          )}
        </div>

        <div
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-black/60 ${
            participant.isMuted ? 'bg-[#EF4444] text-white' : 'bg-black/55 text-[#FFD426]'
          }`}
          title={participant.isMuted ? 'Microphone muted' : 'Microphone active'}
        >
          {participant.isMuted ? (
            <MicOff className="h-3.5 w-3.5" aria-label="Muted" />
          ) : (
            <Mic className="h-3.5 w-3.5" aria-label="Unmuted" />
          )}
        </div>
      </div>
    </div>
  );
}

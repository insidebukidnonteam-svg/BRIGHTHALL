import { useState } from 'react';
import { getInitials } from '../utils/classroom';

interface ProfileAvatarProps {
  name: string;
  avatarUrl?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  showStatusDot?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg' | 'xl', string> = {
  sm: 'h-8 w-8 text-[11px]',
  md: 'h-10 w-10 text-xs',
  lg: 'h-14 w-14 text-base',
  xl: 'h-24 w-24 text-2xl',
};

export function ProfileAvatar({
  name,
  avatarUrl,
  size = 'md',
  online = false,
  showStatusDot = false,
  className = '',
}: ProfileAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const showImage = Boolean(avatarUrl && !imgFailed);

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      <div
        className={`flex items-center justify-center overflow-hidden rounded-full border-2 border-[#0B0F1A] bg-[#FFD426] font-display font-extrabold text-[#0B0F1A] ${SIZE_CLASSES[size]}`}
      >
        {showImage ? (
          <img
            src={avatarUrl}
            alt={`${name} profile picture`}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <span>{getInitials(name)}</span>
        )}
      </div>
      {showStatusDot && (
        <span
          aria-label={online ? 'Online' : 'Offline'}
          title={online ? 'Online' : 'Offline'}
          className={`absolute right-0 bottom-0 h-3 w-3 rounded-full border-2 border-white ${
            online ? 'bg-emerald-500' : 'bg-slate-400'
          }`}
        />
      )}
    </div>
  );
}

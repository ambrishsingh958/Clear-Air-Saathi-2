import React, { useEffect, useState } from 'react';
import { Leaf } from 'lucide-react';

interface AvatarProps {
  initials: string;
  color: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  ring?: boolean;
  label?: string;
}

const SIZE_MAP = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-20 h-20 text-xl',
};

export const Avatar: React.FC<AvatarProps> = React.memo(
  ({ initials, color, size = 'md', ring = false, label }) => {
    return (
      <div
        aria-label={label}
        className={`${SIZE_MAP[size]} rounded-full shrink-0 flex items-center justify-center font-semibold text-white select-none tracking-tight ${
          ring ? 'ring-2 ring-emerald-600 ring-offset-2 ring-offset-white' : ''
        }`}
        style={{ backgroundColor: color || '#166534' }}
      >
        {initials.slice(0, 2).toUpperCase()}
      </div>
    );
  }
);
Avatar.displayName = 'Avatar';

interface ResilientImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  priority?: boolean;
}

export const ResilientImage: React.FC<ResilientImageProps> = React.memo(
  ({ src, alt, className = 'w-full h-64 object-cover', fallbackTitle, priority = false }) => {
    const [failed, setFailed] = useState(false);

    useEffect(() => {
      setFailed(false);
    }, [src]);

    if (!src || failed) {
      return (
        <div
          className={`${className} bg-gradient-to-br from-emerald-50 via-stone-100 to-emerald-100/60 flex flex-col items-center justify-center p-6 text-center border border-stone-200/80`}
        >
          <Leaf className="w-7 h-7 text-emerald-700/70 mb-2" aria-hidden="true" />
          <p className="text-xs font-medium text-stone-600 max-w-xs">
            {fallbackTitle || alt}
          </p>
        </div>
      );
    }

    return (
      <img
        src={src}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={className}
      />
    );
  }
);
ResilientImage.displayName = 'ResilientImage';

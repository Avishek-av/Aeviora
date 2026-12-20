import { useState } from 'react';
import { Stethoscope } from 'lucide-react';

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  variant?: 'portrait' | 'banner';
}

export function SafeImage({
  src,
  alt,
  className = '',
  fallbackLabel,
  variant = 'portrait',
}: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    const initials = (fallbackLabel || alt)
      .split(/\s+/)
      .filter((w) => w && !w.toLowerCase().startsWith('dr'))
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('');

    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#F2ECE3] via-[#E8DFD2] to-[#DDD1C1] text-[#4A392B] select-none ${className}`}
        role="img"
        aria-label={alt}
      >
        {variant === 'portrait' && initials ? (
          <span className="font-display font-semibold text-lg tracking-tight">{initials}</span>
        ) : (
          <div className="flex flex-col items-center gap-2 px-4 text-center">
            <Stethoscope className="w-6 h-6 opacity-80" />
            {fallbackLabel && (
              <span className="text-xs font-medium text-[#544940]">{fallbackLabel}</span>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

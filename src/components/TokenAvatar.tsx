import { useState } from 'react';

interface TokenAvatarProps {
  src?: string;
  name: string;
  symbol: string;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES = {
  sm: 'w-7 h-7 text-[11px]',
  md: 'w-9 h-9 text-xs',
  lg: 'w-11 h-11 text-sm',
};

export function TokenAvatar({ src, name, symbol, size = 'md' }: TokenAvatarProps) {
  const [failed, setFailed] = useState(false);
  const initials = (symbol || name || '?').slice(0, 3).toUpperCase();

  if (!src || failed) {
    return (
      <div
        aria-label={`${name} monogram`}
        className={`${SIZE_CLASSES[size]} shrink-0 rounded-full bg-[#131C2E] border border-slate-700/70 flex items-center justify-center font-mono font-semibold text-emerald-300 select-none`}
      >
        {initials}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={`${name} (${symbol.toUpperCase()}) logo`}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${SIZE_CLASSES[size]} shrink-0 rounded-full object-cover bg-[#131C2E] border border-slate-800`}
    />
  );
}

import React from 'react';
import type { FactionId } from '@gwent/shared';
import { FACTIONS } from '@gwent/shared';

interface FactionCrestProps {
  faction: FactionId;
  size?: number;
}

export const FactionCrest: React.FC<FactionCrestProps> = ({ faction, size = 36 }) => {
  const info = FACTIONS[faction];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-label={info.name}
      style={{ flexShrink: 0, filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.65))' }}
    >
      {/* Shield Base */}
      <path
        d="M24 3L42 10V24C42 35 34 42 24 46C14 42 6 35 6 24V10L24 3Z"
        fill={info.primaryColor}
        stroke={info.accentColor}
        strokeWidth="2.5"
      />
      <path
        d="M24 6.5L38.5 12.2V23.8C38.5 32.8 32 38.6 24 42C16 38.6 9.5 32.8 9.5 23.8V12.2L24 6.5Z"
        fill="none"
        stroke="rgba(255,255,255,0.18)"
        strokeWidth="1"
      />

      {faction === 'northern_realms' && (
        /* Temerian Lilies */
        <g fill={info.accentColor}>
          <path d="M24 12C26 16 26.5 20 24 25C21.5 20 22 16 24 12Z" />
          <path d="M24 23C28 19 32 19 33 23C30 24 27 25 24 27C21 25 18 24 15 23C16 19 20 19 24 23Z" />
          <rect x="22.5" y="25" width="3" height="10" rx="1" />
          <rect x="19" y="29" width="10" height="2.2" rx="1" />
        </g>
      )}

      {faction === 'nilfgaard' && (
        /* Great Sun of Nilfgaard */
        <g fill={info.accentColor}>
          <circle cx="24" cy="24" r="7" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <polygon
              key={deg}
              points="24,10 26,16 22,16"
              transform={`rotate(${deg} 24 24)`}
            />
          ))}
        </g>
      )}

      {faction === 'monsters' && (
        /* Crimson Beast Claw / Fangs */
        <g stroke={info.accentColor} strokeWidth="2.6" strokeLinecap="round">
          <path d="M16 14C18 22 17 29 14 35" />
          <path d="M24 12C25 21 25 29 24 37" />
          <path d="M32 14C30 22 31 29 34 35" />
          <circle cx="24" cy="24" r="3" fill={info.accentColor} stroke="none" />
        </g>
      )}

      {faction === 'scoiatael' && (
        /* Elven Leaf & Crossed Arrows */
        <g stroke={info.accentColor} strokeWidth="2" strokeLinecap="round" fill="none">
          <path d="M24 12C31 16 33 26 24 36C15 26 17 16 24 12Z" fill="rgba(163,190,140,0.28)" />
          <path d="M24 13V36" />
          <path d="M16 20L32 30" />
          <path d="M32 20L16 30" />
        </g>
      )}

      {faction === 'skellige' && (
        /* Skellige Drakkar / Helm */
        <g stroke={info.accentColor} strokeWidth="2.2" strokeLinecap="round" fill="none">
          <path d="M13 28C17 34 31 34 35 28H13Z" fill="rgba(125,211,252,0.22)" />
          <path d="M24 12V28" />
          <path d="M24 14L33 22H24Z" fill={info.accentColor} />
          <path d="M14 25C12 22 13 18 16 17" />
          <path d="M34 25C36 22 35 18 32 17" />
        </g>
      )}
    </svg>
  );
};

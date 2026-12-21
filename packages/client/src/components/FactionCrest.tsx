import React from 'react';
import type { FactionId } from '@gwent/shared';
import { FACTIONS } from '@gwent/shared';
import { FACTION_ASSETS } from '../assets/cardAssets';

interface FactionCrestProps {
  faction: FactionId;
  size?: number;
}

export const FactionCrest: React.FC<FactionCrestProps> = ({ faction, size = 36 }) => {
  const info = FACTIONS[faction];
  return (
    <img
      src={FACTION_ASSETS[faction].shield}
      alt={info.name}
      width={size}
      height={size}
      draggable={false}
      style={{
        width: size,
        height: size,
        objectFit: 'contain',
        flexShrink: 0,
        filter: 'drop-shadow(0 2px 5px rgba(0, 0, 0, 0.75))',
      }}
    />
  );
};

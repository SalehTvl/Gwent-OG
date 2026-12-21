import React from 'react';
import { motion } from 'framer-motion';
import type { CardDefinition } from '@gwent/shared';
import {
  getAbilityIconSrc,
  getCardLgSrc,
  getCardSmSrc,
  getPowerBadgeSrc,
  getRowIconSrc,
} from '../assets/cardAssets';
import { soundManager } from '../audio/soundManager';

interface GwentCardProps {
  card: CardDefinition;
  effectiveStrength?: number;
  /**
   * 'board'   = authentic Witcher 3 sm card + power/row/ability PNG badges (for rows & hand)
   * 'hand'    = slightly larger sm card for the hand tray
   * 'deck'    = full official Witcher 3 lg card (for Deck Builder, Mulligan, Medic, Graveyard)
   * 'inspect' = large official Witcher 3 lg card for right-side board preview
   */
  variant?: 'board' | 'hand' | 'deck' | 'inspect';
  selected?: boolean;
  highlighted?: boolean;
  disabled?: boolean;
  countBadge?: number;
  onClick?: () => void;
  onHover?: (card: CardDefinition | null) => void;
}

export function getAbilityDescription(card: CardDefinition): { title: string; text: string; icon: string | null } | null {
  if (card.type === 'weather') {
    const weatherMap: Record<string, { title: string; text: string; icon: string }> = {
      frost: {
        title: 'Biting Frost',
        text: 'Sets the strength of all Close Combat units to 1 for both players.',
        icon: '/img/icons/card_ability_frost.png',
      },
      fog: {
        title: 'Impenetrable Fog',
        text: 'Sets the strength of all Ranged Combat units to 1 for both players.',
        icon: '/img/icons/card_ability_fog.png',
      },
      rain: {
        title: 'Torrential Rain',
        text: 'Sets the strength of all Siege units to 1 for both players.',
        icon: '/img/icons/card_ability_rain.png',
      },
      storm: {
        title: 'Skellige Storm',
        text: 'Reduces the strength of all Ranged and Siege units to 1 for both players.',
        icon: '/img/icons/card_ability_storm.png',
      },
      clear: {
        title: 'Clear Weather',
        text: 'Removes all Weather cards (Biting Frost, Impenetrable Fog, Torrential Rain) in play.',
        icon: '/img/icons/card_ability_clear.png',
      },
    };
    return card.weather ? weatherMap[card.weather] ?? null : null;
  }

  switch (card.ability) {
    case 'spy':
      return {
        title: 'Spy',
        text: "Place on your opponent's battlefield (counts towards their total) and draw 2 cards from your deck.",
        icon: '/img/icons/card_ability_spy.png',
      };
    case 'medic':
      return {
        title: 'Medic',
        text: 'Choose one non-hero unit card from your discard pile and play it instantly.',
        icon: '/img/icons/card_ability_medic.png',
      };
    case 'tight_bond':
      return {
        title: 'Tight Bond',
        text: 'Place next to a card with the same name to double the strength of both cards.',
        icon: '/img/icons/card_ability_bond.png',
      };
    case 'morale_boost':
      return {
        title: 'Morale Boost',
        text: 'Adds +1 to all units in the row (excluding itself).',
        icon: '/img/icons/card_ability_morale.png',
      };
    case 'muster':
      return {
        title: 'Muster',
        text: 'Find any cards with the same name in your deck and hand and play them instantly.',
        icon: '/img/icons/card_ability_muster.png',
      };
    case 'scorch_row':
      return {
        title: 'Scorch',
        text: "Destroy your enemy's strongest unit(s) in this row if their combined strength is 10 or more.",
        icon: '/img/icons/card_ability_scorch.png',
      };
    case 'scorch_board':
      return {
        title: 'Scorch',
        text: 'Discard after playing. Kills the strongest non-hero card(s) on the battlefield.',
        icon: '/img/icons/card_ability_scorch.png',
      };
    case 'commanders_horn':
      return {
        title: "Commander's Horn",
        text: 'Doubles the strength of all non-hero unit cards in that row. Limited to 1 per row.',
        icon: '/img/icons/card_ability_horn.png',
      };
    case 'decoy':
      return {
        title: 'Decoy',
        text: 'Swap with a non-hero card on your battlefield to return it to your hand.',
        icon: '/img/icons/card_ability_decoy.png',
      };
    case 'mardroeme':
      return {
        title: 'Mardroeme',
        text: 'Triggers transformation of all Berserker cards on the same row.',
        icon: '/img/icons/card_ability_mardroeme.png',
      };
    case 'berserker':
      return {
        title: 'Berserker',
        text: 'Transforms into a bear when a Mardroeme card is on its row.',
        icon: '/img/icons/card_ability_berserker.png',
      };
    case 'avenger':
      return {
        title: 'Avenger',
        text: 'When this card is removed from the battlefield, it summons a powerful new unit card to take its place.',
        icon: '/img/icons/card_ability_avenger.png',
      };
    default:
      if (card.isHero) {
        return {
          title: 'Hero',
          text: 'Not affected by any special cards, weather effects, or abilities.',
          icon: '/img/icons/power_hero.png',
        };
      }
      return null;
  }
}

export const GwentCard: React.FC<GwentCardProps> = ({
  card,
  effectiveStrength,
  variant = 'hand',
  selected = false,
  highlighted = false,
  disabled = false,
  countBadge,
  onClick,
  onHover,
}) => {
  // Large full Witcher 3 card (Deck Builder, Mulligan, Graveyard, Preview)
  // Note: intentionally omits Framer Motion `layout` so CSS Grid resolves exact aspect-ratio row heights with zero overlap
  if (variant === 'deck' || variant === 'inspect') {
    const isInspect = variant === 'inspect';
    return (
      <motion.div
        initial={isInspect ? { opacity: 0, scale: 0.96 } : { opacity: 0 }}
        animate={{
          opacity: disabled ? 0.42 : 1,
          scale: selected ? 1.03 : 1,
        }}
        whileHover={!disabled && !isInspect ? { scale: 1.03, y: -3, zIndex: 20 } : undefined}
        transition={{ duration: 0.14 }}
        onClick={!disabled ? onClick : undefined}
        onMouseEnter={() => {
          if (!isInspect) soundManager.playSfx('ui_card');
          onHover?.(card);
        }}
        onMouseLeave={() => onHover?.(null)}
        style={{
          position: 'relative',
          width: '100%',
          aspectRatio: '410 / 775',
          borderRadius: isInspect ? 12 : 9,
          overflow: 'hidden',
          cursor: disabled ? 'default' : onClick ? 'pointer' : 'default',
          boxShadow: selected
            ? '0 0 20px rgba(253, 224, 71, 0.85), 0 8px 24px rgba(0,0,0,0.85)'
            : highlighted
              ? '0 0 16px rgba(74, 222, 128, 0.85), 0 6px 18px rgba(0,0,0,0.8)'
              : '0 6px 18px rgba(0,0,0,0.75)',
          border: selected
            ? '2px solid #fde047'
            : highlighted
              ? '2px solid #4ade80'
              : '1px solid rgba(218, 165, 32, 0.25)',
          background: '#110c07',
        }}
      >
        <img
          src={getCardLgSrc(card.id)}
          alt={card.name}
          draggable={false}
          loading="lazy"
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            display: 'block',
          }}
        />

        {countBadge !== undefined && countBadge > 0 && (
          <div
            style={{
              position: 'absolute',
              bottom: '4%',
              right: '6%',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 3,
              padding: '2px 7px',
              borderRadius: 4,
              background: 'rgba(12, 8, 4, 0.86)',
              border: '1px solid rgba(218, 165, 32, 0.6)',
              color: '#f7d774',
              fontSize: '0.78rem',
              fontWeight: 700,
            }}
          >
            <img src="/img/icons/preview_count.png" alt="" style={{ width: 13, height: 13 }} />
            {countBadge}
          </div>
        )}
      </motion.div>
    );
  }

  // Board / Hand compact Witcher 3 card (authentic sm art + PNG overlays)
  const shownStrength = effectiveStrength ?? card.strength;
  const isBuffed =
    card.type === 'unit' && !card.isHero && effectiveStrength !== undefined && effectiveStrength > card.strength;
  const isDebuffed =
    card.type === 'unit' && !card.isHero && effectiveStrength !== undefined && effectiveStrength < card.strength;

  const strengthColor = card.isHero
    ? '#ffffff'
    : isBuffed
      ? '#15803d'
      : isDebuffed
        ? '#dc2626'
        : '#111111';

  const powerBadgeSrc = getPowerBadgeSrc(card.type, card.isHero, card.ability, card.weather);
  const rowIconSrc = card.type === 'unit' ? getRowIconSrc(card.rows) : null;
  const abilityIconSrc = card.type === 'unit' ? getAbilityIconSrc(card.ability) : null;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.82, y: -14 }}
      animate={{
        opacity: disabled ? 0.62 : 1,
        scale: selected ? 1.09 : 1,
        y: selected ? -10 : 0,
      }}
      exit={{ opacity: 0, scale: 0.72, filter: 'brightness(1.8)' }}
      whileHover={
        !disabled
          ? { y: variant === 'hand' ? -12 : -3, scale: variant === 'hand' ? 1.07 : 1.03, zIndex: 35 }
          : undefined
      }
      transition={{ type: 'spring', stiffness: 460, damping: 30 }}
      onClick={!disabled ? onClick : undefined}
      onMouseEnter={() => {
        if (!disabled && variant === 'hand') soundManager.playSfx('ui_card');
        onHover?.(card);
      }}
      onMouseLeave={() => onHover?.(null)}
      className={`gwent-sm-card ${selected ? 'selected' : ''} ${highlighted ? 'highlighted' : ''}`}
      style={{
        position: 'relative',
        height: '100%',
        aspectRatio: '310 / 452',
        borderRadius: 4,
        overflow: 'visible',
        cursor: disabled ? 'default' : onClick ? 'pointer' : 'default',
        flexShrink: 0,
        boxShadow: selected
          ? '0 0 0 2px #fde047, 0 0 16px rgba(253, 224, 71, 0.85), 0 6px 16px rgba(0,0,0,0.85)'
          : highlighted
            ? '0 0 0 2px #4ade80, 0 0 14px rgba(74, 222, 128, 0.85), 0 4px 12px rgba(0,0,0,0.8)'
            : '0 3px 10px rgba(0, 0, 0, 0.85)',
      }}
    >
      {/* Official Witcher 3 Row Artwork */}
      <img
        src={getCardSmSrc(card.id)}
        alt={card.name}
        draggable={false}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          borderRadius: 4,
          display: 'block',
          border: card.isHero ? '1px solid rgba(245, 158, 11, 0.8)' : '1px solid rgba(40, 30, 18, 0.9)',
        }}
      />

      {/* Top-Left Power / Special / Weather Badge */}
      <div
        style={{
          position: 'absolute',
          top: card.isHero ? '-7%' : '-4%',
          left: card.isHero ? '-9%' : '-6%',
          width: card.isHero ? '58%' : '42%',
          height: card.isHero ? '40%' : '29%',
          backgroundImage: `url(${powerBadgeSrc})`,
          backgroundSize: 'contain',
          backgroundRepeat: 'no-repeat',
          backgroundPosition: 'top left',
          pointerEvents: 'none',
          zIndex: 3,
        }}
      >
        {card.type === 'unit' && (
          <span
            style={{
              position: 'absolute',
              top: card.isHero ? '17%' : '15%',
              left: card.isHero ? '13%' : '8%',
              width: card.isHero ? '52%' : '70%',
              textAlign: 'center',
              fontFamily: "'Arial Narrow', 'Inter', sans-serif",
              fontWeight: 800,
              fontSize: variant === 'hand' ? 'clamp(10px, 1.0vw, 16px)' : 'clamp(9px, 0.9vw, 14px)',
              lineHeight: 1,
              color: strengthColor,
              textShadow: card.isHero
                ? '0 1px 2px rgba(0,0,0,0.95)'
                : isBuffed || isDebuffed
                  ? '0 0 2px rgba(255,255,255,0.9)'
                  : 'none',
            }}
          >
            {shownStrength}
          </span>
        )}
      </div>

      {/* Bottom-Right Row Icon (Close / Ranged / Siege / Agile) */}
      {rowIconSrc && (
        <img
          src={rowIconSrc}
          alt=""
          draggable={false}
          style={{
            position: 'absolute',
            bottom: '3%',
            right: '3%',
            width: '30%',
            aspectRatio: '1 / 1',
            objectFit: 'contain',
            pointerEvents: 'none',
            zIndex: 3,
            filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.8))',
          }}
        />
      )}

      {/* Bottom-Left Ability Icon (Spy / Medic / Bond / Muster / Morale / Scorch / Horn) */}
      {abilityIconSrc && (
        <img
          src={abilityIconSrc}
          alt=""
          draggable={false}
          style={{
            position: 'absolute',
            bottom: '3%',
            left: '3%',
            width: '30%',
            aspectRatio: '1 / 1',
            objectFit: 'contain',
            pointerEvents: 'none',
            zIndex: 3,
            filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.8))',
          }}
        />
      )}
    </motion.div>
  );
};

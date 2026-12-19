import React from 'react';
import { motion } from 'framer-motion';
import {
  Crosshair,
  Eye,
  Flame,
  Heart,
  Link2,
  Megaphone,
  Shield,
  Skull,
  Snowflake,
  CloudFog,
  CloudRain,
  Sun,
  Swords,
  Users,
  Sparkles,
  RefreshCw,
  Castle,
  Plus,
} from 'lucide-react';
import type { ArtArchetype, CardDefinition, FactionId } from '@gwent/shared';
import { FACTIONS } from '@gwent/shared';

interface GwentCardProps {
  card: CardDefinition;
  effectiveStrength?: number;
  size?: 'board' | 'hand' | 'deck' | 'inspect';
  selected?: boolean;
  highlighted?: boolean;
  disabled?: boolean;
  countBadge?: number;
  onClick?: () => void;
  onHover?: (card: CardDefinition | null) => void;
}

const FACTION_PALETTES: Record<FactionId | 'neutral', { bg: string; accent: string; glow: string }> = {
  northern_realms: { bg: 'linear-gradient(160deg, #1b3b66 0%, #0f2038 100%)', accent: '#60a5fa', glow: 'rgba(96,165,250,0.35)' },
  nilfgaard: { bg: 'linear-gradient(160deg, #2d2618 0%, #120f0a 100%)', accent: '#eab308', glow: 'rgba(234,179,8,0.35)' },
  monsters: { bg: 'linear-gradient(160deg, #5c1616 0%, #240808 100%)', accent: '#f97316', glow: 'rgba(249,115,22,0.38)' },
  scoiatael: { bg: 'linear-gradient(160deg, #1d422a 0%, #0c1f13 100%)', accent: '#86efac', glow: 'rgba(134,239,172,0.3)' },
  skellige: { bg: 'linear-gradient(160deg, #322454 0%, #161028 100%)', accent: '#7dd3fc', glow: 'rgba(125,211,252,0.35)' },
  neutral: { bg: 'linear-gradient(160deg, #423322 0%, #1f170f 100%)', accent: '#e6c26e', glow: 'rgba(230,194,110,0.35)' },
};

function renderArtGlyph(archetype: ArtArchetype, color: string, size: number) {
  switch (archetype) {
    case 'weather_frost':
      return <Snowflake size={size} color="#bae6fd" strokeWidth={1.6} />;
    case 'weather_fog':
      return <CloudFog size={size} color="#cbd5e1" strokeWidth={1.6} />;
    case 'weather_rain':
      return <CloudRain size={size} color="#60a5fa" strokeWidth={1.6} />;
    case 'weather_storm':
      return <CloudRain size={size} color="#a78bfa" strokeWidth={1.6} />;
    case 'weather_clear':
      return <Sun size={size} color="#fde047" strokeWidth={1.6} />;
    case 'special_horn':
      return <Megaphone size={size} color="#fbbf24" strokeWidth={1.6} />;
    case 'special_scorch':
      return <Flame size={size} color="#fb923c" strokeWidth={1.6} />;
    case 'special_decoy':
      return <RefreshCw size={size} color="#e2e8f0" strokeWidth={1.6} />;
    case 'special_mardroeme':
      return <Sparkles size={size} color="#c084fc" strokeWidth={1.6} />;
    case 'spy':
      return <Eye size={size} color={color} strokeWidth={1.5} />;
    case 'medic':
      return <Heart size={size} color="#f87171" strokeWidth={1.5} />;
    case 'siege':
      return <Castle size={size} color={color} strokeWidth={1.5} />;
    case 'archer':
      return <Crosshair size={size} color={color} strokeWidth={1.5} />;
    case 'monster':
    case 'vampire':
    case 'crone':
      return <Skull size={size} color={color} strokeWidth={1.5} />;
    case 'witcher':
      return <Swords size={size} color="#fde68a" strokeWidth={1.7} />;
    case 'sorceress':
      return <Sparkles size={size} color="#e879f9" strokeWidth={1.6} />;
    default:
      return <Shield size={size} color={color} strokeWidth={1.5} />;
  }
}

export function getAbilityMeta(card: CardDefinition): { label: string; desc: string; icon: React.ReactNode } | null {
  if (card.type === 'weather') {
    const map: Record<string, { label: string; desc: string }> = {
      frost: { label: 'Biting Frost', desc: 'Sets all non-hero Melee units on both sides to 1 strength.' },
      fog: { label: 'Impenetrable Fog', desc: 'Sets all non-hero Ranged units on both sides to 1 strength.' },
      rain: { label: 'Torrential Rain', desc: 'Sets all non-hero Siege units on both sides to 1 strength.' },
      storm: { label: 'Skellige Storm', desc: 'Sets all non-hero Ranged and Siege units to 1 strength.' },
      clear: { label: 'Clear Weather', desc: 'Removes all active weather effects from the board.' },
    };
    const info = card.weather ? map[card.weather] : undefined;
    return info ? { ...info, icon: <Sun size={11} /> } : null;
  }

  switch (card.ability) {
    case 'spy':
      return { label: 'Spy', desc: 'Place on opponent’s battlefield and draw 2 cards from your deck.', icon: <Eye size={11} /> };
    case 'medic':
      return { label: 'Medic', desc: 'Revive 1 non-hero unit from your discard pile and play it instantly.', icon: <Heart size={11} /> };
    case 'tight_bond':
      return { label: 'Tight Bond', desc: 'Multiplies strength by the number of matching bonded units on the same row.', icon: <Link2 size={11} /> };
    case 'morale_boost':
      return { label: 'Morale Boost', desc: 'Adds +1 strength to all other non-hero units on the same row.', icon: <Plus size={11} /> };
    case 'muster':
      return { label: 'Muster', desc: 'Immediately summons all matching cards from your deck and hand.', icon: <Users size={11} /> };
    case 'scorch_row':
      return { label: 'Scorch (Row)', desc: 'Destroys strongest enemy unit(s) in matching row if row total ≥ 10.', icon: <Flame size={11} /> };
    case 'scorch_board':
      return { label: 'Scorch', desc: 'Destroys the strongest non-hero unit(s) across the entire battlefield.', icon: <Flame size={11} /> };
    case 'commanders_horn':
      return { label: "Commander's Horn", desc: 'Doubles the strength of all non-hero units on this row.', icon: <Megaphone size={11} /> };
    case 'decoy':
      return { label: 'Decoy', desc: 'Swap with a non-hero unit on your board to return it to your hand.', icon: <RefreshCw size={11} /> };
    case 'mardroeme':
      return { label: 'Mardroeme', desc: 'Transforms all Berserker cards on the same row into fierce bears.', icon: <Sparkles size={11} /> };
    case 'berserker':
      return { label: 'Berserker', desc: 'Transforms into a powerful Vidkaarl when Mardroeme is active on its row.', icon: <Skull size={11} /> };
    case 'avenger':
      return { label: 'Avenger', desc: 'When removed from the battlefield, summons a powerful unit next round.', icon: <Sparkles size={11} /> };
    default:
      return null;
  }
}

function renderRowIcon(card: CardDefinition) {
  if (card.type !== 'unit') return null;
  if (card.rows.length > 1) {
    return (
      <span title="Agile (Melee or Ranged)" style={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}>
        <Swords size={10} />
      </span>
    );
  }
  const r = card.rows[0];
  if (r === 'melee') return <Swords size={11} />;
  if (r === 'ranged') return <Crosshair size={11} />;
  return <Castle size={11} />;
}

const SIZE_STYLES = {
  board: { width: 64, height: 88, glyph: 22, font: '0.58rem', badge: 20 },
  hand: { width: 76, height: 108, glyph: 26, font: '0.64rem', badge: 22 },
  deck: { width: 112, height: 164, glyph: 38, font: '0.74rem', badge: 26 },
  inspect: { width: 220, height: 325, glyph: 64, font: '0.95rem', badge: 36 },
};

export const GwentCard: React.FC<GwentCardProps> = ({
  card,
  effectiveStrength,
  size = 'hand',
  selected = false,
  highlighted = false,
  disabled = false,
  countBadge,
  onClick,
  onHover,
}) => {
  const dims = SIZE_STYLES[size];
  const palette = FACTION_PALETTES[card.faction];
  const shownStrength = effectiveStrength ?? card.strength;
  const abilityMeta = getAbilityMeta(card);

  const isBuffed =
    card.type === 'unit' && !card.isHero && effectiveStrength !== undefined && effectiveStrength > card.strength;
  const isDebuffed =
    card.type === 'unit' && !card.isHero && effectiveStrength !== undefined && effectiveStrength < card.strength;

  const strengthColor = card.isHero
    ? '#fef08a'
    : isBuffed
      ? '#16a34a'
      : isDebuffed
        ? '#dc2626'
        : '#1e160f';

  const borderColor = selected
    ? '#fde047'
    : highlighted
      ? '#4ade80'
      : card.isHero
        ? '#d97706'
        : '#a68b5b';

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.88, y: -8 }}
      animate={{
        opacity: disabled ? 0.55 : 1,
        scale: selected ? 1.08 : 1,
        y: selected ? -10 : 0,
      }}
      exit={{ opacity: 0, scale: 0.78 }}
      whileHover={
        !disabled && size !== 'inspect'
          ? { y: size === 'hand' ? -12 : -4, scale: size === 'hand' ? 1.07 : 1.04, zIndex: 30 }
          : undefined
      }
      transition={{ type: 'spring', stiffness: 420, damping: 28 }}
      onClick={!disabled ? onClick : undefined}
      onMouseEnter={() => onHover?.(card)}
      onMouseLeave={() => onHover?.(null)}
      style={{
        width: dims.width,
        height: dims.height,
        borderRadius: size === 'inspect' ? 10 : 6,
        border: `2px solid ${borderColor}`,
        background: card.isHero
          ? 'linear-gradient(180deg, #3a2710 0%, #1c1207 100%)'
          : 'linear-gradient(180deg, #ebe0c9 0%, #d4c099 100%)',
        boxShadow: selected
          ? '0 0 18px rgba(253, 224, 71, 0.75), 0 8px 20px rgba(0,0,0,0.7)'
          : highlighted
            ? '0 0 14px rgba(74, 222, 128, 0.75), 0 6px 14px rgba(0,0,0,0.6)'
            : '0 4px 12px rgba(0,0,0,0.6)',
        position: 'relative',
        overflow: 'hidden',
        cursor: disabled ? 'default' : onClick ? 'pointer' : 'default',
        display: 'flex',
        flexDirection: 'column',
        flexShrink: 0,
      }}
    >
      {/* Artwork Upper Frame */}
      <div
        style={{
          flex: size === 'inspect' ? '0 0 56%' : '1 1 68%',
          background: palette.bg,
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          borderBottom: `1px solid ${card.isHero ? '#b45309' : '#9c8357'}`,
        }}
      >
        {/* Subtle radial glow behind emblem */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: `radial-gradient(circle at 50% 45%, ${palette.glow}, transparent 70%)`,
          }}
        />
        {/* Hero Sunburst Corner */}
        {card.isHero && (
          <div
            style={{
              position: 'absolute',
              top: -8,
              left: -8,
              width: dims.badge * 1.65,
              height: dims.badge * 1.65,
              background: 'radial-gradient(circle, #f59e0b 0%, #92400e 65%, transparent 72%)',
              opacity: 0.9,
            }}
          />
        )}

        {/* Art Glyph */}
        <div style={{ position: 'relative', zIndex: 1, opacity: 0.92 }}>
          {renderArtGlyph(card.archetype, palette.accent, dims.glyph)}
        </div>

        {/* Strength Badge (top-left) */}
        {card.type === 'unit' && (
          <div
            style={{
              position: 'absolute',
              top: 3,
              left: 3,
              width: dims.badge,
              height: dims.badge,
              borderRadius: '50%',
              background: card.isHero
                ? 'radial-gradient(circle at 35% 30%, #451a03, #1c0a00)'
                : 'radial-gradient(circle at 35% 30%, #ffffff, #e5dac3)',
              border: `2px solid ${card.isHero ? '#fbbf24' : '#78623d'}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: size === 'inspect' ? '1rem' : size === 'deck' ? '0.82rem' : '0.72rem',
              color: strengthColor,
              zIndex: 3,
              boxShadow: '0 2px 4px rgba(0,0,0,0.5)',
            }}
          >
            {shownStrength}
          </div>
        )}

        {/* Combat Row Badge (left below strength or bottom-left of art) */}
        {card.type === 'unit' && (
          <div
            style={{
              position: 'absolute',
              top: dims.badge + 6,
              left: 4,
              width: size === 'inspect' ? 24 : 18,
              height: size === 'inspect' ? 24 : 18,
              borderRadius: '50%',
              background: 'linear-gradient(180deg, #b8862d, #704e14)',
              border: '1px solid #f5d68a',
              color: '#1a1106',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 3,
            }}
          >
            {renderRowIcon(card)}
          </div>
        )}

        {/* Ability Icon Badge (bottom-right of art) */}
        {abilityMeta && (
          <div
            title={`${abilityMeta.label}: ${abilityMeta.desc}`}
            style={{
              position: 'absolute',
              bottom: 3,
              right: 3,
              width: size === 'inspect' ? 26 : 18,
              height: size === 'inspect' ? 26 : 18,
              borderRadius: '50%',
              background: 'rgba(20, 14, 9, 0.88)',
              border: '1px solid #e6c26e',
              color: '#f5d68a',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 3,
            }}
          >
            {abilityMeta.icon}
          </div>
        )}

        {/* Count Badge for Deck Builder */}
        {countBadge !== undefined && countBadge > 0 && (
          <div
            style={{
              position: 'absolute',
              top: 3,
              right: 3,
              padding: '1px 5px',
              borderRadius: 4,
              background: 'rgba(12, 8, 5, 0.88)',
              border: '1px solid #c59b43',
              color: '#fde68a',
              fontSize: '0.68rem',
              fontWeight: 700,
              zIndex: 4,
            }}
          >
            x{countBadge}
          </div>
        )}
      </div>

      {/* Parchment Nameplate / Description */}
      <div
        style={{
          flex: size === 'inspect' ? '1 1 44%' : '0 0 auto',
          padding: size === 'inspect' ? '10px 12px' : size === 'deck' ? '5px 6px' : '3px 4px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: size === 'inspect' ? 'space-between' : 'center',
          alignItems: 'center',
          textAlign: 'center',
          background: card.isHero
            ? 'linear-gradient(180deg, #2b1d0e 0%, #1a1108 100%)'
            : 'linear-gradient(180deg, #efe5cf 0%, #d8c6a0 100%)',
          color: card.isHero ? '#fef3c7' : '#1e160f',
        }}
      >
        <div
          className="font-display"
          style={{
            fontSize: dims.font,
            fontWeight: 700,
            lineHeight: 1.15,
            width: '100%',
            overflowWrap: 'anywhere',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {card.name}
        </div>

        {size === 'inspect' && (
          <>
            <div
              style={{
                fontSize: '0.72rem',
                color: card.isHero ? '#fbbf24' : '#6b4f24',
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                marginTop: 2,
              }}
            >
              {card.isHero ? 'Hero • ' : ''}
              {card.faction === 'neutral' ? 'Neutral' : FACTIONS[card.faction].name}
            </div>

            {abilityMeta && (
              <div
                style={{
                  fontSize: '0.74rem',
                  lineHeight: 1.25,
                  padding: '4px 6px',
                  borderRadius: 4,
                  background: card.isHero ? 'rgba(255,255,255,0.07)' : 'rgba(30,22,15,0.08)',
                  width: '100%',
                }}
              >
                <strong>{abilityMeta.label}:</strong> {abilityMeta.desc}
              </div>
            )}

            <div
              className="font-lore"
              style={{
                fontSize: '0.78rem',
                fontStyle: 'italic',
                opacity: 0.8,
                lineHeight: 1.2,
              }}
            >
              “{card.quote}”
            </div>
          </>
        )}
      </div>
    </motion.div>
  );
};

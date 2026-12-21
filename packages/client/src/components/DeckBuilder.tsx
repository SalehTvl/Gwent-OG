import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, RotateCcw, X } from 'lucide-react';
import {
  FACTION_LIST,
  FACTIONS,
  getCardDef,
  getCollectionForFaction,
  getLeadersByFaction,
  LEADERS,
  MAX_SPECIAL_CARDS,
  MIN_UNIT_CARDS,
  validateDeck,
} from '@gwent/shared';
import type { CardDefinition } from '@gwent/shared';
import { useGameStore } from '../store/useGameStore';
import { getLeaderLgSrc } from '../assets/cardAssets';
import { FactionCrest } from './FactionCrest';
import { GwentCard } from './GwentCard';
import { soundManager } from '../audio/soundManager';

type FilterTab = 'all' | 'melee' | 'ranged' | 'siege' | 'hero' | 'special';

export const DeckBuilder: React.FC = () => {
  const { activeFaction, decks, setActiveFaction, updateDeck, resetDeck, setScreen, lobby, pushToast } =
    useGameStore();
  const [filter, setFilter] = useState<FilterTab>('all');
  const [showLeaderModal, setShowLeaderModal] = useState(false);

  useEffect(() => {
    if (!showLeaderModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowLeaderModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showLeaderModal]);

  const deck = decks[activeFaction];
  const factionInfo = FACTIONS[activeFaction];
  const leader = LEADERS[deck.leaderId];
  const factionLeaders = getLeadersByFaction(activeFaction);
  const validation = useMemo(() => validateDeck(deck), [deck]);

  const deckCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const id of deck.cardIds) {
      map[id] = (map[id] ?? 0) + 1;
    }
    return map;
  }, [deck.cardIds]);

  const collection = useMemo(() => {
    return getCollectionForFaction(activeFaction)
      .filter((c) => {
        if (filter === 'all') return true;
        if (filter === 'hero') return c.isHero;
        if (filter === 'special') return c.type !== 'unit';
        return c.type === 'unit' && c.rows.includes(filter);
      })
      .sort((a, b) => b.strength - a.strength || a.name.localeCompare(b.name));
  }, [activeFaction, filter]);

  const deckEntries = useMemo(() => {
    return Object.entries(deckCounts)
      .map(([id, count]) => ({ def: getCardDef(id), count }))
      .filter(({ def }) => {
        if (filter === 'all') return true;
        if (filter === 'hero') return def.isHero;
        if (filter === 'special') return def.type !== 'unit';
        return def.type === 'unit' && def.rows.includes(filter);
      })
      .sort((a, b) => b.def.strength - a.def.strength || a.def.name.localeCompare(b.def.name));
  }, [deckCounts, filter]);

  const cycleFaction = (dir: -1 | 1) => {
    soundManager.playSfx('ui_card');
    const idx = FACTION_LIST.findIndex((f) => f.id === activeFaction);
    const next = FACTION_LIST[(idx + dir + FACTION_LIST.length) % FACTION_LIST.length]!;
    setActiveFaction(next.id);
  };

  const addCardToDeck = (def: CardDefinition) => {
    const current = deckCounts[def.id] ?? 0;
    if (current >= def.maxCopies) return;
    if (def.type !== 'unit' && validation.specialCount >= MAX_SPECIAL_CARDS) {
      pushToast(`Special card limit reached (${MAX_SPECIAL_CARDS} max).`, 'error');
      return;
    }
    soundManager.playSfx('ui_card_bank');
    updateDeck(activeFaction, {
      ...deck,
      cardIds: [...deck.cardIds, def.id],
    });
  };

  const removeCardFromDeck = (defId: string) => {
    const idx = deck.cardIds.indexOf(defId);
    if (idx === -1) return;
    soundManager.playSfx('ui_card_bank');
    const nextIds = [...deck.cardIds];
    nextIds.splice(idx, 1);
    updateDeck(activeFaction, {
      ...deck,
      cardIds: nextIds,
    });
  };

  const selectLeader = (leaderId: string) => {
    soundManager.playSfx('ui_card_bank');
    updateDeck(activeFaction, { ...deck, leaderId });
    setShowLeaderModal(false);
  };

  const filterButtons: Array<{ id: FilterTab; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'melee', label: 'Close Combat' },
    { id: 'ranged', label: 'Ranged' },
    { id: 'siege', label: 'Siege' },
    { id: 'hero', label: 'Heroes' },
    { id: 'special', label: 'Special' },
  ];

  return (
    <div
      className="gwent-tavern-bg"
      style={{
        height: '100%',
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        padding: '16px 28px',
        overflow: 'hidden',
      }}
    >
      {/* Top Faction Switcher Header */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '190px 1fr 190px',
          alignItems: 'center',
          marginBottom: 12,
          paddingBottom: 10,
          borderBottom: '1px solid var(--border-brass)',
        }}
      >
        <button
          className="btn-gwent"
          style={{ width: 'fit-content' }}
          onClick={() => setScreen(lobby ? 'lobby' : 'menu')}
        >
          <ArrowLeft size={16} /> {lobby ? 'Back to Lobby' : 'Main Menu'}
        </button>

        <div style={{ textAlign: 'center' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 18 }}>
            <button className="btn-gwent" style={{ padding: 6 }} aria-label="Previous faction" onClick={() => cycleFaction(-1)}>
              <ChevronLeft size={18} />
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <FactionCrest faction={activeFaction} size={46} />
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.16em' }}>
                  Chosen Faction
                </div>
                <div className="font-display" style={{ fontSize: '1.5rem', color: 'var(--gold-bright)', fontWeight: 700 }}>
                  {factionInfo.name}
                </div>
              </div>
            </div>
            <button className="btn-gwent" style={{ padding: 6 }} aria-label="Next faction" onClick={() => cycleFaction(1)}>
              <ChevronRight size={18} />
            </button>
          </div>
          <div style={{ fontSize: '0.8rem', color: '#c9b38c', marginTop: 4 }}>
            <strong style={{ color: 'var(--gold-mid)' }}>FACTION PERK:</strong> {factionInfo.perkDescription}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button className="btn-gwent" onClick={() => resetDeck(activeFaction)}>
            <RotateCcw size={14} /> Reset Starter
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginBottom: 12 }}>
        {filterButtons.map((tab) => (
          <button
            key={tab.id}
            className={`btn-gwent ${filter === tab.id ? 'btn-gwent-primary' : ''}`}
            style={{ padding: '6px 14px', fontSize: '0.74rem' }}
            onClick={() => setFilter(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Authentic 3-Column Witcher 3 Deck Builder */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'grid',
          gridTemplateColumns: '1fr 240px 1fr',
          gap: 20,
        }}
      >
        {/* Left: Card Collection (Official Witcher 3 lg cards) */}
        <div className="panel-wood" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, padding: 14 }}>
          <div
            className="font-display"
            style={{
              textAlign: 'center',
              color: 'var(--gold-bright)',
              fontSize: '0.96rem',
              marginBottom: 10,
              paddingBottom: 8,
              borderBottom: '1px solid rgba(212,175,55,0.2)',
            }}
          >
            Card Collection <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>(Click to Add)</span>
          </div>
          <div
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(128px, 1fr))',
              gridAutoRows: 'max-content',
              gap: 14,
              alignContent: 'start',
              padding: 6,
            }}
          >
            {collection.map((card) => {
              const inDeck = deckCounts[card.id] ?? 0;
              const remaining = card.maxCopies - inDeck;
              const specialCapped = card.type !== 'unit' && validation.specialCount >= MAX_SPECIAL_CARDS;
              return (
                <div key={card.id} style={{ width: '100%' }}>
                  <GwentCard
                    card={card}
                    variant="deck"
                    countBadge={remaining}
                    disabled={remaining <= 0 || specialCapped}
                    onClick={() => addCardToDeck(card)}
                  />
                </div>
              );
            })}
          </div>
        </div>

        {/* Center: Official Leader Portrait & Deck Statistics (compact so all stats + alert stay above fold at 1024x600) */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, overflowY: 'auto', padding: '2px' }}>
          <div className="font-display" style={{ fontSize: '0.78rem', color: 'var(--gold-mid)', letterSpacing: '0.12em' }}>
            LEADER
          </div>

          <div
            onClick={() => setShowLeaderModal(true)}
            style={{
              width: 'clamp(92px, 14vh, 142px)',
              aspectRatio: '410 / 775',
              borderRadius: 9,
              overflow: 'hidden',
              cursor: 'pointer',
              border: '1px solid rgba(218, 165, 32, 0.5)',
              boxShadow: '0 8px 26px rgba(0, 0, 0, 0.85)',
              flexShrink: 0,
            }}
            title="Click to change Leader"
          >
            <img
              src={getLeaderLgSrc(deck.leaderId)}
              alt={leader?.name}
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          </div>

          <button
            className="btn-gwent"
            style={{ width: '100%', padding: '6px 10px', fontSize: '0.7rem' }}
            onClick={() => setShowLeaderModal(true)}
          >
            Change Leader ({factionLeaders.length})
          </button>

          {/* Official Witcher 3 Deck Stats */}
          <div className="panel-wood" style={{ width: '100%', padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.84rem' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: 'var(--text-muted)' }}>
                <img src="/img/icons/deck_stats_count.png" alt="" style={{ width: 18, height: 18 }} />
                Total Cards
              </span>
              <strong style={{ color: '#f0cf7b', fontSize: '0.96rem' }}>{deck.cardIds.length}</strong>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.84rem' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: 'var(--text-muted)' }}>
                <img src="/img/icons/deck_stats_unit.png" alt="" style={{ width: 18, height: 18 }} />
                Unit Cards
              </span>
              <strong style={{ color: validation.unitCount >= MIN_UNIT_CARDS ? '#86efac' : '#f87171', fontSize: '0.96rem' }}>
                {validation.unitCount}/{MIN_UNIT_CARDS}
              </strong>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.84rem' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: 'var(--text-muted)' }}>
                <img src="/img/icons/deck_stats_special.png" alt="" style={{ width: 18, height: 18 }} />
                Special Cards
              </span>
              <strong style={{ color: validation.specialCount <= MAX_SPECIAL_CARDS ? '#86efac' : '#f87171', fontSize: '0.96rem' }}>
                {validation.specialCount}/{MAX_SPECIAL_CARDS}
              </strong>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.84rem' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: 'var(--text-muted)' }}>
                <img src="/img/icons/deck_stats_strength.png" alt="" style={{ width: 18, height: 18 }} />
                Unit Strength
              </span>
              <strong style={{ color: '#f0cf7b', fontSize: '0.96rem' }}>{validation.totalStrength}</strong>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.84rem' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: 'var(--text-muted)' }}>
                <img src="/img/icons/deck_stats_hero.png" alt="" style={{ width: 18, height: 18 }} />
                Hero Cards
              </span>
              <strong style={{ color: '#fbbf24', fontSize: '0.96rem' }}>{validation.heroCount}</strong>
            </div>

            {!validation.valid && (
              <div
                role="alert"
                style={{
                  marginTop: 4,
                  padding: '8px 10px',
                  borderRadius: 4,
                  background: 'rgba(127, 29, 29, 0.55)',
                  border: '1px solid #f87171',
                  color: '#fecaca',
                  fontSize: '0.75rem',
                  lineHeight: 1.35,
                }}
              >
                {validation.errors[0]}
              </div>
            )}
          </div>
        </div>

        {/* Right: Cards in Deck (Official Witcher 3 lg cards) */}
        <div className="panel-wood" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, padding: 14 }}>
          <div
            className="font-display"
            style={{
              textAlign: 'center',
              color: 'var(--gold-bright)',
              fontSize: '0.96rem',
              marginBottom: 10,
              paddingBottom: 8,
              borderBottom: '1px solid rgba(212,175,55,0.2)',
            }}
          >
            Cards in Deck <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>(Click to Remove)</span>
          </div>
          <div
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(128px, 1fr))',
              gridAutoRows: 'max-content',
              gap: 14,
              alignContent: 'start',
              padding: 6,
            }}
          >
            {deckEntries.map(({ def, count }) => (
              <div key={def.id} style={{ width: '100%' }}>
                <GwentCard
                  card={def}
                  variant="deck"
                  countBadge={count}
                  onClick={() => removeCardFromDeck(def.id)}
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Official Leader Selection Modal */}
      {showLeaderModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(6, 5, 4, 0.9)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 60,
          }}
          onClick={() => setShowLeaderModal(false)}
        >
          <div
            className="panel-solid"
            style={{ padding: 24, maxWidth: 880, width: '92vw', maxHeight: '85vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 className="font-display" style={{ color: 'var(--gold-bright)' }}>
                Select {factionInfo.name} Leader
              </h2>
              <button
                className="btn-gwent"
                style={{ padding: 6 }}
                aria-label="Close leader selection"
                onClick={() => setShowLeaderModal(false)}
              >
                <X size={16} />
              </button>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                gap: 16,
              }}
            >
              {factionLeaders.map((l) => {
                const isSelected = l.id === deck.leaderId;
                return (
                  <div
                    key={l.id}
                    onClick={() => selectLeader(l.id)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 8,
                      padding: 10,
                      borderRadius: 8,
                      cursor: 'pointer',
                      border: `2px solid ${isSelected ? '#fde047' : 'rgba(218,165,32,0.25)'}`,
                      background: isSelected ? 'rgba(184, 139, 50, 0.16)' : 'rgba(14, 10, 6, 0.85)',
                    }}
                  >
                    <img
                      src={getLeaderLgSrc(l.id)}
                      alt={l.name}
                      style={{
                        width: '100%',
                        aspectRatio: '410 / 775',
                        objectFit: 'cover',
                        borderRadius: 8,
                      }}
                    />
                    <div style={{ fontSize: '0.76rem', color: '#d6c3a1', textAlign: 'center', lineHeight: 1.3 }}>
                      {l.description}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

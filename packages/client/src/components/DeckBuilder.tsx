import React, { useMemo, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, RotateCcw, Shield, Sparkles, Swords } from 'lucide-react';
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
import { FactionCrest } from './FactionCrest';
import { GwentCard } from './GwentCard';

type FilterTab = 'all' | 'melee' | 'ranged' | 'siege' | 'hero' | 'special';

export const DeckBuilder: React.FC = () => {
  const { activeFaction, decks, setActiveFaction, updateDeck, resetDeck, setScreen, lobby } =
    useGameStore();
  const [filter, setFilter] = useState<FilterTab>('all');
  const [inspectedCard, setInspectedCard] = useState<CardDefinition | null>(null);
  const [showLeaderModal, setShowLeaderModal] = useState(false);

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
    const idx = FACTION_LIST.findIndex((f) => f.id === activeFaction);
    const next = FACTION_LIST[(idx + dir + FACTION_LIST.length) % FACTION_LIST.length]!;
    setActiveFaction(next.id);
  };

  const addCardToDeck = (def: CardDefinition) => {
    const current = deckCounts[def.id] ?? 0;
    if (current >= def.maxCopies) return;
    if (def.type !== 'unit' && validation.specialCount >= MAX_SPECIAL_CARDS) return;
    updateDeck(activeFaction, {
      ...deck,
      cardIds: [...deck.cardIds, def.id],
    });
  };

  const removeCardFromDeck = (defId: string) => {
    const idx = deck.cardIds.indexOf(defId);
    if (idx === -1) return;
    const nextIds = [...deck.cardIds];
    nextIds.splice(idx, 1);
    updateDeck(activeFaction, {
      ...deck,
      cardIds: nextIds,
    });
  };

  const selectLeader = (leaderId: string) => {
    updateDeck(activeFaction, { ...deck, leaderId });
    setShowLeaderModal(false);
  };

  const filterButtons: Array<{ id: FilterTab; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'melee', label: 'Melee' },
    { id: 'ranged', label: 'Ranged' },
    { id: 'siege', label: 'Siege' },
    { id: 'hero', label: 'Heroes' },
    { id: 'special', label: 'Specials' },
  ];

  return (
    <div
      className="gwent-tabletop"
      style={{
        height: '100%',
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        padding: '16px 24px',
        overflow: 'hidden',
      }}
    >
      {/* Top Faction Selector Header (matches Witcher 3 deck.png) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '180px 1fr 180px',
          alignItems: 'center',
          marginBottom: 14,
          paddingBottom: 12,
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
            <button className="btn-gwent" style={{ padding: 6 }} onClick={() => cycleFaction(-1)}>
              <ChevronLeft size={18} />
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <FactionCrest faction={activeFaction} size={42} />
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.14em' }}>
                  Chosen Faction
                </div>
                <div className="font-display" style={{ fontSize: '1.45rem', color: 'var(--gold-bright)', fontWeight: 700 }}>
                  {factionInfo.name}
                </div>
              </div>
            </div>
            <button className="btn-gwent" style={{ padding: 6 }} onClick={() => cycleFaction(1)}>
              <ChevronRight size={18} />
            </button>
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--gold-mid)', marginTop: 4 }}>
            FACTION PERK: {factionInfo.perkDescription}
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

      {/* 3-Column Deck Builder Body */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'grid',
          gridTemplateColumns: '1fr 270px 1fr',
          gap: 18,
        }}
      >
        {/* Left: Card Collection */}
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
              overflowY: 'auto',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(114px, 1fr))',
              gap: 12,
              alignContent: 'start',
              padding: 4,
            }}
          >
            {collection.map((card) => {
              const inDeck = deckCounts[card.id] ?? 0;
              const remaining = card.maxCopies - inDeck;
              return (
                <div key={card.id} style={{ display: 'flex', justifyContent: 'center' }}>
                  <GwentCard
                    card={card}
                    size="deck"
                    countBadge={remaining}
                    disabled={remaining <= 0}
                    onClick={() => addCardToDeck(card)}
                    onHover={setInspectedCard}
                  />
                </div>
              );
            })}
          </div>
        </div>

        {/* Center: Leader, Stats, & Card Inspector */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0, overflowY: 'auto' }}>
          {/* Leader Card Box */}
          <div className="panel-wood" style={{ padding: 14, textAlign: 'center' }}>
            <div className="font-display" style={{ fontSize: '0.78rem', color: 'var(--gold-mid)', marginBottom: 6 }}>
              LEADER
            </div>
            <div
              style={{
                padding: '12px 10px',
                borderRadius: 6,
                background: 'linear-gradient(180deg, rgba(64,44,24,0.85), rgba(22,14,8,0.95))',
                border: '1px solid var(--gold-mid)',
                marginBottom: 10,
              }}
            >
              <div className="font-display" style={{ fontSize: '0.95rem', color: 'var(--gold-bright)', fontWeight: 700 }}>
                {leader?.name}
              </div>
              <div style={{ fontSize: '0.76rem', color: '#fde68a', marginBottom: 6 }}>
                {leader?.title}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', lineHeight: 1.35 }}>
                {leader?.description}
              </div>
            </div>
            <button
              className="btn-gwent"
              style={{ width: '100%', padding: '7px 12px', fontSize: '0.74rem' }}
              onClick={() => setShowLeaderModal(true)}
            >
              Change Leader ({factionLeaders.length})
            </button>
          </div>

          {/* Deck Statistics */}
          <div className="panel-wood" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem' }}>
              <span style={{ color: 'var(--text-muted)' }}>Total Cards</span>
              <strong style={{ color: 'var(--gold-bright)' }}>{deck.cardIds.length}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem' }}>
              <span style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Swords size={13} /> Unit Cards
              </span>
              <strong style={{ color: validation.unitCount >= MIN_UNIT_CARDS ? '#86efac' : '#f87171' }}>
                {validation.unitCount} / {MIN_UNIT_CARDS} min
              </strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem' }}>
              <span style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Sparkles size={13} /> Special Cards
              </span>
              <strong style={{ color: validation.specialCount <= MAX_SPECIAL_CARDS ? '#86efac' : '#f87171' }}>
                {validation.specialCount} / {MAX_SPECIAL_CARDS} max
              </strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem' }}>
              <span style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Shield size={13} /> Total Strength
              </span>
              <strong style={{ color: 'var(--gold-bright)' }}>{validation.totalStrength}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem' }}>
              <span style={{ color: 'var(--text-muted)' }}>Hero Cards</span>
              <strong style={{ color: '#fbbf24' }}>{validation.heroCount}</strong>
            </div>
          </div>

          {/* Hovered Card Preview */}
          {inspectedCard && (
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <GwentCard card={inspectedCard} size="inspect" />
            </div>
          )}
        </div>

        {/* Right: Cards in Deck */}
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
              overflowY: 'auto',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(114px, 1fr))',
              gap: 12,
              alignContent: 'start',
              padding: 4,
            }}
          >
            {deckEntries.map(({ def, count }) => (
              <div key={def.id} style={{ display: 'flex', justifyContent: 'center' }}>
                <GwentCard
                  card={def}
                  size="deck"
                  countBadge={count}
                  onClick={() => removeCardFromDeck(def.id)}
                  onHover={setInspectedCard}
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Leader Selection Modal */}
      {showLeaderModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(8,5,3,0.84)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 60,
          }}
          onClick={() => setShowLeaderModal(false)}
        >
          <div
            className="panel-wood"
            style={{ padding: 24, maxWidth: 680, width: '92vw' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-display" style={{ color: 'var(--gold-bright)', marginBottom: 14 }}>
              Select {factionInfo.name} Leader
            </h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
              {factionLeaders.map((l) => {
                const isSelected = l.id === deck.leaderId;
                return (
                  <div
                    key={l.id}
                    onClick={() => selectLeader(l.id)}
                    style={{
                      padding: 14,
                      borderRadius: 6,
                      cursor: 'pointer',
                      border: `2px solid ${isSelected ? '#fde047' : 'var(--border-brass)'}`,
                      background: isSelected ? 'rgba(184, 139, 50, 0.2)' : 'rgba(18, 12, 7, 0.8)',
                    }}
                  >
                    <div className="font-display" style={{ color: 'var(--gold-bright)', fontWeight: 700 }}>
                      {l.name}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: '#fde68a', marginBottom: 6 }}>
                      {l.title} {l.passive ? '(Passive)' : ''}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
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

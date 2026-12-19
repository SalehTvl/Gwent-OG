import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Castle,
  Crosshair,
  Flag,
  Hand,
  Megaphone,
  MessageSquare,
  RotateCcw,
  ScrollText,
  Send,
  Skull,
  Sparkles,
  Swords,
  Trophy,
  X,
} from 'lucide-react';
import { FACTIONS, getCardDef, LEADERS } from '@gwent/shared';
import type {
  CardDefinition,
  CardInstance,
  ClientGameView,
  CombatRow,
  RowState,
} from '@gwent/shared';
import { useGameStore } from '../store/useGameStore';
import { FactionCrest } from './FactionCrest';
import { GwentCard } from './GwentCard';

/** Mirrors engine.ts effective strength calculation for accurate board card badge coloring */
function computeEffectiveStrength(
  view: ClientGameView,
  isOpponent: boolean,
  rowName: CombatRow,
  unit: CardInstance,
): number {
  const def = getCardDef(unit.definitionId);
  if (def.type !== 'unit') return 0;
  if (def.isHero) return def.strength;

  const side = isOpponent ? view.opponent : view.me;
  const row = side.board[rowName];
  let value = def.strength;

  const isWeathered =
    (rowName === 'melee' && view.weather.frost) ||
    (rowName === 'ranged' && view.weather.fog) ||
    (rowName === 'siege' && view.weather.rain);

  if (isWeathered && value > 1) {
    const hasKingBran = side.leaderId === 'king_bran' && !side.leaderDisabled;
    value = hasKingBran ? Math.ceil(value / 2) : 1;
  }

  if (def.ability === 'tight_bond' && def.bondGroup) {
    let bondCount = 0;
    for (const u of row.units) {
      const uDef = getCardDef(u.definitionId);
      if (uDef.ability === 'tight_bond' && uDef.bondGroup === def.bondGroup) bondCount++;
    }
    if (bondCount >= 2) value *= bondCount;
  }

  let morale = 0;
  for (const u of row.units) {
    if (u.instanceId === unit.instanceId) continue;
    if (getCardDef(u.definitionId).ability === 'morale_boost') morale++;
  }
  value += morale;

  const hasHornUnit = row.units.some(
    (u) => u.instanceId !== unit.instanceId && getCardDef(u.definitionId).ability === 'commanders_horn',
  );
  if (row.hornActive || hasHornUnit) {
    value *= 2;
  }

  return value;
}

const ROW_META: Record<CombatRow, { label: string; icon: React.ReactNode }> = {
  melee: { label: 'Close Combat', icon: <Swords size={15} /> },
  ranged: { label: 'Ranged Combat', icon: <Crosshair size={15} /> },
  siege: { label: 'Siege', icon: <Castle size={15} /> },
};

export const GameBoard: React.FC = () => {
  const {
    gameView,
    isAiMatch,
    opponentConnected,
    rematchOfferedBy,
    chat,
    sendGameAction,
    sendChat,
    requestRematch,
    exitMatchToMenu,
  } = useGameStore();

  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [hoveredCard, setHoveredCard] = useState<CardDefinition | null>(null);
  const [rightTab, setRightTab] = useState<'log' | 'chat'>('log');
  const [chatInput, setChatInput] = useState('');
  const [graveyardModal, setGraveyardModal] = useState<{ title: string; cards: CardInstance[] } | null>(null);
  const [confirmForfeit, setConfirmForfeit] = useState(false);

  if (!gameView) return null;

  const { me, opponent, phase, weather, pendingChoice, scores } = gameView;
  const isMyTurn = phase === 'playing' && gameView.activePlayerId === me.id && !me.passed && !pendingChoice;
  const selectedCard = useMemo(
    () => me.hand.find((c) => c.instanceId === selectedCardId) ?? null,
    [me.hand, selectedCardId],
  );
  const selectedDef = selectedCard ? getCardDef(selectedCard.definitionId) : null;

  const myLeader = LEADERS[me.leaderId];
  const oppLeader = LEADERS[opponent.leaderId];
  const canUseLeader = isMyTurn && !me.leaderUsed && !me.leaderDisabled && !myLeader?.passive;

  const isSelectingDecoyTarget =
    (selectedDef?.ability === 'decoy') || pendingChoice?.type === 'decoy_target';

  const getValidRowsForSelected = (): CombatRow[] => {
    if (!selectedDef || !isMyTurn) return [];
    if (selectedDef.type === 'weather' || selectedDef.ability === 'scorch_board') return [];
    if (selectedDef.ability === 'commanders_horn') {
      return (['melee', 'ranged', 'siege'] as CombatRow[]).filter((r) => !me.board[r].hornActive);
    }
    if (selectedDef.ability === 'mardroeme') {
      return ['melee', 'ranged', 'siege'];
    }
    if (selectedDef.type === 'unit') {
      return selectedDef.rows;
    }
    return [];
  };

  const validRows = getValidRowsForSelected();

  const handleHandCardClick = (card: CardInstance) => {
    if (!isMyTurn) return;
    const def = getCardDef(card.definitionId);

    // If clicking already selected card that needs no target choice -> play immediately!
    if (selectedCardId === card.instanceId) {
      if (def.type === 'weather' || def.ability === 'scorch_board') {
        sendGameAction({ type: 'PLAY_CARD', cardInstanceId: card.instanceId });
        setSelectedCardId(null);
        return;
      }
      if (def.type === 'unit' && def.rows.length === 1) {
        sendGameAction({
          type: 'PLAY_CARD',
          cardInstanceId: card.instanceId,
          targetRow: def.rows[0],
        });
        setSelectedCardId(null);
        return;
      }
      setSelectedCardId(null);
      return;
    }

    setSelectedCardId(card.instanceId);
  };

  const handleRowClick = (isOppRow: boolean, rowName: CombatRow) => {
    if (!isMyTurn || !selectedCard || !selectedDef) return;

    // Weather or Scorch plays anywhere
    if (selectedDef.type === 'weather' || selectedDef.ability === 'scorch_board') {
      sendGameAction({ type: 'PLAY_CARD', cardInstanceId: selectedCard.instanceId });
      setSelectedCardId(null);
      return;
    }

    // Spies go to opponent's matching row
    if (selectedDef.ability === 'spy' && isOppRow && selectedDef.rows.includes(rowName)) {
      sendGameAction({
        type: 'PLAY_CARD',
        cardInstanceId: selectedCard.instanceId,
        targetRow: rowName,
      });
      setSelectedCardId(null);
      return;
    }

    // Friendly rows for normal units, agile, horn, mardroeme
    if (!isOppRow && validRows.includes(rowName) && selectedDef.ability !== 'spy') {
      sendGameAction({
        type: 'PLAY_CARD',
        cardInstanceId: selectedCard.instanceId,
        targetRow: rowName,
      });
      setSelectedCardId(null);
    }
  };

  const handleBoardUnitClick = (isOppRow: boolean, unit: CardInstance) => {
    if (isOppRow) return;
    const uDef = getCardDef(unit.definitionId);
    if (uDef.type !== 'unit' || uDef.isHero) return;

    if (pendingChoice?.type === 'decoy_target') {
      sendGameAction({ type: 'RESOLVE_CHOICE', targetUnitInstanceId: unit.instanceId });
      setSelectedCardId(null);
      return;
    }
    if (isMyTurn && selectedCard && selectedDef?.ability === 'decoy') {
      sendGameAction({
        type: 'PLAY_CARD',
        cardInstanceId: selectedCard.instanceId,
        targetUnitInstanceId: unit.instanceId,
      });
      setSelectedCardId(null);
    }
  };

  const renderCombatRow = (isOppRow: boolean, rowName: CombatRow, rowState: RowState, rowScore: number) => {
    const isWeathered =
      (rowName === 'melee' && weather.frost) ||
      (rowName === 'ranged' && weather.fog) ||
      (rowName === 'siege' && weather.rain);

    const weatherClass =
      rowName === 'melee' && weather.frost
        ? 'weather-overlay-frost'
        : rowName === 'ranged' && weather.fog
          ? 'weather-overlay-fog'
          : rowName === 'siege' && weather.rain
            ? 'weather-overlay-rain'
            : '';

    const isSpyTarget =
      isOppRow && isMyTurn && selectedDef?.ability === 'spy' && selectedDef.rows.includes(rowName);
    const isFriendlyTarget =
      !isOppRow && isMyTurn && selectedDef?.ability !== 'spy' && validRows.includes(rowName);
    const isClickableRow = isSpyTarget || isFriendlyTarget;

    return (
      <div
        key={`${isOppRow ? 'opp' : 'me'}_${rowName}`}
        onClick={() => handleRowClick(isOppRow, rowName)}
        style={{
          display: 'grid',
          gridTemplateColumns: '48px 54px 1fr',
          alignItems: 'center',
          height: 94,
          borderRadius: 4,
          position: 'relative',
          overflow: 'hidden',
          background: isClickableRow
            ? 'rgba(184, 139, 50, 0.22)'
            : 'rgba(20, 13, 8, 0.72)',
          border: `1px solid ${
            isClickableRow
              ? '#fde047'
              : isWeathered
                ? 'rgba(147, 197, 253, 0.45)'
                : 'rgba(197, 155, 67, 0.24)'
          }`,
          cursor: isClickableRow ? 'pointer' : 'default',
          transition: 'border-color 0.15s ease, background 0.15s ease',
        }}
      >
        {/* Animated Weather Overlay */}
        {isWeathered && (
          <div
            className={weatherClass}
            style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 1 }}
          />
        )}

        {/* Row Total Score Circle */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2,
          }}
        >
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: '50%',
              background: 'radial-gradient(circle at 35% 30%, #f5ebd6, #c4ae82)',
              border: '2px solid #8a6a2a',
              color: '#1b120a',
              fontWeight: 800,
              fontSize: '0.92rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 2px 6px rgba(0,0,0,0.6)',
            }}
          >
            {rowScore}
          </div>
          <div style={{ color: 'var(--gold-dim)', marginTop: 2 }}>{ROW_META[rowName].icon}</div>
        </div>

        {/* Commander's Horn Slot */}
        <div
          style={{
            height: '82%',
            borderRight: '1px solid rgba(197,155,67,0.2)',
            borderLeft: '1px solid rgba(197,155,67,0.2)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: rowState.hornActive
              ? 'radial-gradient(circle, rgba(234,179,8,0.35), rgba(120,70,10,0.18))'
              : 'rgba(10, 6, 3, 0.35)',
            zIndex: 2,
          }}
          title={rowState.hornActive ? "Commander's Horn Active (2x)" : "Commander's Horn Slot"}
        >
          <Megaphone
            size={20}
            color={rowState.hornActive ? '#fde047' : 'rgba(197,155,67,0.28)'}
          />
        </div>

        {/* Units Track */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: rowState.units.length > 9 ? -14 : 5,
            padding: '0 8px',
            overflowX: 'auto',
            zIndex: 2,
          }}
        >
          <AnimatePresence>
            {rowState.units.map((u) => {
              const def = getCardDef(u.definitionId);
              const eff = computeEffectiveStrength(gameView, isOppRow, rowName, u);
              const isDecoyCandidate = !isOppRow && isSelectingDecoyTarget && def.type === 'unit' && !def.isHero;
              return (
                <div
                  key={u.instanceId}
                  onClick={(e) => {
                    if (isDecoyCandidate) {
                      e.stopPropagation();
                      handleBoardUnitClick(isOppRow, u);
                    }
                  }}
                >
                  <GwentCard
                    card={def}
                    effectiveStrength={eff}
                    size="board"
                    highlighted={isDecoyCandidate}
                    onHover={setHoveredCard}
                  />
                </div>
              );
            })}
          </AnimatePresence>
          {rowState.units.length === 0 && (
            <span
              className="font-display"
              style={{ fontSize: '0.68rem', color: 'rgba(197,155,67,0.25)', letterSpacing: '0.16em' }}
            >
              {ROW_META[rowName].label.toUpperCase()}
            </span>
          )}
        </div>
      </div>
    );
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    sendChat(chatInput);
    setChatInput('');
  };

  const sortedHand = [...me.hand].sort((a, b) => {
    const da = getCardDef(a.definitionId);
    const db = getCardDef(b.definitionId);
    if (da.type !== db.type) return da.type === 'unit' ? -1 : 1;
    return db.strength - da.strength || da.name.localeCompare(db.name);
  });

  return (
    <div
      className="gwent-tabletop"
      style={{
        height: '100%',
        width: '100%',
        display: 'grid',
        gridTemplateColumns: 'minmax(195px, 230px) minmax(0, 1fr) minmax(185px, 215px)',
        gap: 10,
        padding: 10,
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      {/* ===================== LEFT SIDEBAR: LEADERS, HUD, WEATHER ===================== */}
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 8, minHeight: 0 }}>
        {/* Opponent Leader */}
        <div
          className="panel-wood"
          style={{
            padding: '8px 10px',
            opacity: opponent.leaderUsed || opponent.leaderDisabled ? 0.52 : 1,
          }}
          title={oppLeader?.description}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="font-display" style={{ fontSize: '0.72rem', color: 'var(--gold-bright)' }}>
              {oppLeader?.name}
            </span>
            <span style={{ fontSize: '0.64rem', color: opponent.leaderDisabled ? '#f87171' : 'var(--text-muted)' }}>
              {opponent.leaderDisabled ? 'DISABLED' : opponent.leaderUsed ? 'USED' : 'READY'}
            </span>
          </div>
          <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{oppLeader?.title}</div>
        </div>

        {/* Opponent Profile & Total Score */}
        <div
          className="panel-wood"
          style={{
            padding: '10px 12px',
            borderColor: gameView.activePlayerId === opponent.id && phase === 'playing' ? '#fde047' : 'var(--border-brass)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <FactionCrest faction={opponent.faction} size={36} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="font-display" style={{ fontSize: '0.86rem', color: 'var(--text-light)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {opponent.name}
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                {FACTIONS[opponent.faction].name}
              </div>
            </div>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: '50%',
                background: scores.opponent.total > scores.me.total
                  ? 'radial-gradient(circle, #fde047, #b45309)'
                  : 'radial-gradient(circle, #3f2d1e, #1a110a)',
                border: '2px solid #e6c26e',
                color: scores.opponent.total > scores.me.total ? '#1a0f04' : '#fef3c7',
                fontWeight: 800,
                fontSize: '1.1rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 2px 10px rgba(0,0,0,0.65)',
              }}
            >
              {scores.opponent.total}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.78rem', color: 'var(--gold-bright)' }}>
              <Hand size={14} /> {opponent.handCount}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <div className={`gem-ruby ${opponent.gems >= 1 ? 'active' : 'lost'}`} />
              <div className={`gem-ruby ${opponent.gems >= 2 ? 'active' : 'lost'}`} />
            </div>
            {opponent.passed && (
              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#fbbf24', letterSpacing: '0.08em' }}>
                PASSED
              </span>
            )}
          </div>
          {!opponentConnected && !isAiMatch && (
            <div style={{ fontSize: '0.7rem', color: '#f87171', marginTop: 4 }}>Opponent reconnecting...</div>
          )}
        </div>

        {/* Active Weather Zone */}
        <div
          className="panel-wood"
          style={{
            padding: 10,
            minHeight: 86,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <div className="font-display" style={{ fontSize: '0.68rem', color: 'var(--gold-dim)', letterSpacing: '0.14em' }}>
            ROUND {gameView.roundNumber} • WEATHER
          </div>
          {weather.cards.length === 0 ? (
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>Clear Skies</div>
          ) : (
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', justifyContent: 'center' }}>
              {weather.cards.map((wc) => (
                <GwentCard key={wc.instanceId} card={getCardDef(wc.definitionId)} size="board" onHover={setHoveredCard} />
              ))}
            </div>
          )}
        </div>

        {/* Action Controls: Pass & Forfeit */}
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            className="btn-gwent btn-gwent-primary"
            style={{ flex: 1, padding: '10px 8px', fontSize: '0.8rem' }}
            disabled={!isMyTurn}
            onClick={() => {
              setSelectedCardId(null);
              sendGameAction({ type: 'PASS' });
            }}
          >
            Pass Round
          </button>
          <button
            className="btn-gwent btn-gwent-danger"
            style={{ padding: '10px 10px' }}
            title="Forfeit Match"
            onClick={() => setConfirmForfeit(true)}
          >
            <Flag size={15} />
          </button>
        </div>

        {/* My Profile & Total Score */}
        <div
          className="panel-wood"
          style={{
            padding: '10px 12px',
            borderColor: isMyTurn ? '#4ade80' : 'var(--border-brass)',
            boxShadow: isMyTurn ? '0 0 16px rgba(74, 222, 128, 0.25)' : undefined,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <FactionCrest faction={me.faction} size={36} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="font-display" style={{ fontSize: '0.86rem', color: 'var(--gold-bright)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {me.name}
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                {FACTIONS[me.faction].name}
              </div>
            </div>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: '50%',
                background: scores.me.total > scores.opponent.total
                  ? 'radial-gradient(circle, #fde047, #b45309)'
                  : 'radial-gradient(circle, #3f2d1e, #1a110a)',
                border: '2px solid #e6c26e',
                color: scores.me.total > scores.opponent.total ? '#1a0f04' : '#fef3c7',
                fontWeight: 800,
                fontSize: '1.1rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 2px 10px rgba(0,0,0,0.65)',
              }}
            >
              {scores.me.total}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.78rem', color: 'var(--gold-bright)' }}>
              <Hand size={14} /> {me.hand.length}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <div className={`gem-ruby ${me.gems >= 1 ? 'active' : 'lost'}`} />
              <div className={`gem-ruby ${me.gems >= 2 ? 'active' : 'lost'}`} />
            </div>
            {me.passed ? (
              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#fbbf24' }}>PASSED</span>
            ) : isMyTurn ? (
              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#4ade80' }}>YOUR TURN</span>
            ) : null}
          </div>
        </div>

        {/* My Leader Card (Clickable!) */}
        <button
          className="panel-wood"
          disabled={!canUseLeader}
          onClick={() => {
            setSelectedCardId(null);
            sendGameAction({ type: 'USE_LEADER' });
          }}
          style={{
            padding: '10px 12px',
            textAlign: 'left',
            cursor: canUseLeader ? 'pointer' : 'default',
            borderColor: canUseLeader ? '#fde047' : 'var(--border-brass)',
            opacity: me.leaderUsed || me.leaderDisabled ? 0.52 : 1,
          }}
          title={myLeader?.description}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
            <span className="font-display" style={{ fontSize: '0.76rem', color: 'var(--gold-bright)', fontWeight: 700 }}>
              <Sparkles size={12} style={{ display: 'inline', marginRight: 4 }} />
              {myLeader?.name}
            </span>
            <span style={{ fontSize: '0.64rem', color: canUseLeader ? '#4ade80' : 'var(--text-muted)' }}>
              {me.leaderDisabled ? 'DISABLED' : myLeader?.passive ? 'PASSIVE' : me.leaderUsed ? 'USED' : 'ACTIVATE'}
            </span>
          </div>
          <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', lineHeight: 1.25 }}>
            {myLeader?.title} — {myLeader?.description}
          </div>
        </button>
      </div>

      {/* ===================== CENTER: 6 COMBAT ROWS + HAND TRAY ===================== */}
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 6, minHeight: 0, minWidth: 0 }}>
        {/* Status Banner */}
        <div
          style={{
            textAlign: 'center',
            padding: '4px 12px',
            borderRadius: 4,
            background: isMyTurn ? 'rgba(22, 101, 52, 0.35)' : 'rgba(20, 13, 8, 0.65)',
            border: `1px solid ${isMyTurn ? 'rgba(74,222,128,0.45)' : 'rgba(197,155,67,0.2)'}`,
            fontSize: '0.78rem',
            color: isMyTurn ? '#bbf7d0' : 'var(--gold-bright)',
          }}
        >
          {selectedDef
            ? selectedDef.ability === 'decoy'
              ? 'Click a highlighted non-hero unit on your board to swap with Decoy.'
              : selectedDef.type === 'weather' || selectedDef.ability === 'scorch_board'
                ? `Click ${selectedDef.name} again (or any row) to cast it.`
                : selectedDef.ability === 'spy'
                  ? `Click opponent's highlighted row to deploy spy ${selectedDef.name}.`
                  : `Click a highlighted row to play ${selectedDef.name} (or click card again).`
            : gameView.opponentChoosing
              ? `${opponent.name} is making a selection...`
              : isMyTurn
                ? 'Your turn — Select a card from your hand, use your Leader, or Pass.'
                : `Waiting for ${opponent.name}...`}
        </div>

        {/* Opponent 3 Rows: Siege -> Ranged -> Melee */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {renderCombatRow(true, 'siege', opponent.board.siege, scores.opponent.siege)}
          {renderCombatRow(true, 'ranged', opponent.board.ranged, scores.opponent.ranged)}
          {renderCombatRow(true, 'melee', opponent.board.melee, scores.opponent.melee)}
        </div>

        {/* Gold Center Divider */}
        <div
          style={{
            height: 3,
            background: 'linear-gradient(90deg, transparent, #c59b43, #fde68a, #c59b43, transparent)',
            borderRadius: 2,
          }}
        />

        {/* Player 3 Rows: Melee -> Ranged -> Siege */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {renderCombatRow(false, 'melee', me.board.melee, scores.me.melee)}
          {renderCombatRow(false, 'ranged', me.board.ranged, scores.me.ranged)}
          {renderCombatRow(false, 'siege', me.board.siege, scores.me.siege)}
        </div>

        {/* Hand Tray */}
        <div
          className="panel-wood"
          style={{
            height: 124,
            padding: '8px 12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: sortedHand.length > 10 ? -6 : 6,
            overflowX: 'auto',
          }}
        >
          <AnimatePresence>
            {sortedHand.map((card) => (
              <GwentCard
                key={card.instanceId}
                card={getCardDef(card.definitionId)}
                size="hand"
                selected={selectedCardId === card.instanceId}
                disabled={!isMyTurn}
                onClick={() => handleHandCardClick(card)}
                onHover={setHoveredCard}
              />
            ))}
          </AnimatePresence>
          {sortedHand.length === 0 && (
            <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
              No cards remaining in hand
            </span>
          )}
        </div>
      </div>

      {/* ===================== RIGHT SIDEBAR: DECKS, GRAVEYARDS, LOG/CHAT ===================== */}
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 8, minHeight: 0 }}>
        {/* Opponent Graveyard & Deck */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <button
            className="panel-wood"
            style={{ padding: '10px 6px', textAlign: 'center', cursor: 'pointer' }}
            onClick={() => setGraveyardModal({ title: `${opponent.name}'s Discard Pile`, cards: opponent.graveyard })}
          >
            <Skull size={18} color="#9ca3af" style={{ marginBottom: 4 }} />
            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Discard</div>
            <strong style={{ color: 'var(--gold-bright)' }}>{opponent.graveyard.length}</strong>
          </button>
          <div className="panel-wood" style={{ padding: '10px 6px', textAlign: 'center' }}>
            <FactionCrest faction={opponent.faction} size={22} />
            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Deck</div>
            <strong style={{ color: 'var(--gold-bright)' }}>{opponent.deckCount}</strong>
          </div>
        </div>

        {/* Hovered Card Inspector OR Battle Log / Chat */}
        <div className="panel-wood" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: 10 }}>
          {hoveredCard ? (
            <div style={{ margin: 'auto', display: 'flex', justifyContent: 'center' }}>
              <GwentCard card={hoveredCard} size="inspect" />
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                <button
                  className={`btn-gwent ${rightTab === 'log' ? 'btn-gwent-primary' : ''}`}
                  style={{ flex: 1, padding: '5px 6px', fontSize: '0.68rem' }}
                  onClick={() => setRightTab('log')}
                >
                  <ScrollText size={12} /> Log
                </button>
                {!isAiMatch && (
                  <button
                    className={`btn-gwent ${rightTab === 'chat' ? 'btn-gwent-primary' : ''}`}
                    style={{ flex: 1, padding: '5px 6px', fontSize: '0.68rem' }}
                    onClick={() => setRightTab('chat')}
                  >
                    <MessageSquare size={12} /> Chat ({chat.length})
                  </button>
                )}
              </div>

              {rightTab === 'log' ? (
                <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {[...gameView.log].reverse().map((entry) => (
                    <div
                      key={entry.id}
                      style={{
                        fontSize: '0.73rem',
                        lineHeight: 1.32,
                        color: entry.playerId === me.id ? '#fde68a' : 'var(--text-muted)',
                        borderBottom: '1px solid rgba(255,255,255,0.04)',
                        paddingBottom: 4,
                      }}
                    >
                      {entry.message}
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 5, marginBottom: 6 }}>
                    {chat.map((m) => (
                      <div key={m.id} style={{ fontSize: '0.76rem', lineHeight: 1.3 }}>
                        <strong style={{ color: m.senderId === me.id ? '#fde047' : '#93c5fd' }}>
                          {m.senderName}:
                        </strong>{' '}
                        {m.text}
                      </div>
                    ))}
                  </div>
                  <form onSubmit={handleSendChat} style={{ display: 'flex', gap: 4 }}>
                    <input
                      className="input-gwent"
                      style={{ flex: 1, padding: '5px 8px', fontSize: '0.76rem', minWidth: 0 }}
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Chat..."
                      maxLength={200}
                    />
                    <button type="submit" className="btn-gwent" style={{ padding: '5px 8px' }}>
                      <Send size={13} />
                    </button>
                  </form>
                </>
              )}
            </>
          )}
        </div>

        {/* My Graveyard & Deck */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <button
            className="panel-wood"
            style={{ padding: '10px 6px', textAlign: 'center', cursor: 'pointer' }}
            onClick={() => setGraveyardModal({ title: 'Your Discard Pile', cards: me.graveyard })}
          >
            <Skull size={18} color="#9ca3af" style={{ marginBottom: 4 }} />
            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Discard</div>
            <strong style={{ color: 'var(--gold-bright)' }}>{me.graveyard.length}</strong>
          </button>
          <div className="panel-wood" style={{ padding: '10px 6px', textAlign: 'center' }}>
            <FactionCrest faction={me.faction} size={22} />
            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Deck</div>
            <strong style={{ color: 'var(--gold-bright)' }}>{me.deck.length}</strong>
          </div>
        </div>
      </div>

      {/* ===================== OVERLAYS & MODALS ===================== */}

      {/* 1. Scoia'tael Coin Flip Choice */}
      {phase === 'coin_flip_choice' && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(8,5,3,0.84)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 50,
          }}
        >
          <div className="panel-wood" style={{ padding: '26px 32px', textAlign: 'center', maxWidth: 440 }}>
            <h2 className="font-display" style={{ color: 'var(--gold-bright)', marginBottom: 10 }}>
              Scoia&apos;tael Initiative
            </h2>
            {gameView.coinFlipChooserId === me.id ? (
              <>
                <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', marginBottom: 18 }}>
                  Your faction perk lets you decide who takes the first turn!
                </p>
                <div style={{ display: 'flex', gap: 12 }}>
                  <button
                    className="btn-gwent btn-gwent-primary"
                    style={{ flex: 1 }}
                    onClick={() => sendGameAction({ type: 'CHOOSE_FIRST_PLAYER', firstPlayerId: me.id })}
                  >
                    I Go First
                  </button>
                  <button
                    className="btn-gwent"
                    style={{ flex: 1 }}
                    onClick={() => sendGameAction({ type: 'CHOOSE_FIRST_PLAYER', firstPlayerId: opponent.id })}
                  >
                    Opponent Goes First
                  </button>
                </div>
              </>
            ) : (
              <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                {opponent.name} is choosing who goes first...
              </p>
            )}
          </div>
        </div>
      )}

      {/* 2. Mulligan / Redraw Overlay */}
      {phase === 'mulligan' && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(8,5,3,0.88)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            zIndex: 50,
          }}
        >
          <div className="panel-wood" style={{ padding: '24px 28px', maxWidth: 960, width: '95vw', textAlign: 'center' }}>
            <h2 className="font-display" style={{ color: 'var(--gold-bright)', fontSize: '1.35rem', marginBottom: 6 }}>
              {me.mulliganDone
                ? `Waiting for ${opponent.name} to finish redrawing...`
                : `Redraw Up to ${me.mulliganRemaining} Card${me.mulliganRemaining === 1 ? '' : 's'}`}
            </h2>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: 18 }}>
              {me.mulliganDone
                ? 'Your starting hand is locked in.'
                : 'Click any card in your hand to swap it for a random card from your deck.'}
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginBottom: 20 }}>
              {sortedHand.map((card) => (
                <GwentCard
                  key={card.instanceId}
                  card={getCardDef(card.definitionId)}
                  size="deck"
                  disabled={me.mulliganDone || me.mulliganRemaining <= 0}
                  onClick={() => sendGameAction({ type: 'MULLIGAN_CARD', cardInstanceId: card.instanceId })}
                />
              ))}
            </div>

            {!me.mulliganDone && (
              <button
                className="btn-gwent btn-gwent-primary"
                style={{ padding: '12px 28px' }}
                onClick={() => sendGameAction({ type: 'FINISH_MULLIGAN' })}
              >
                Finish Redrawing &amp; Begin Battle
              </button>
            )}
          </div>
        </div>
      )}

      {/* 3. Pending Choice Modal (Medic / Leader graveyard / Weather pick) */}
      {pendingChoice && pendingChoice.type !== 'decoy_target' && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(8,5,3,0.85)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 55,
          }}
        >
          <div className="panel-wood" style={{ padding: 24, maxWidth: 820, width: '92vw', textAlign: 'center' }}>
            <h2 className="font-display" style={{ color: 'var(--gold-bright)', marginBottom: 14 }}>
              {pendingChoice.prompt}
            </h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 12, maxHeight: '60vh', overflowY: 'auto', padding: 6 }}>
              {(pendingChoice.candidates ?? []).map((cand) => {
                const def = getCardDef(cand.definitionId);
                return (
                  <GwentCard
                    key={cand.instanceId}
                    card={def}
                    size="deck"
                    onClick={() =>
                      sendGameAction({
                        type: 'RESOLVE_CHOICE',
                        cardInstanceId: cand.instanceId,
                        targetRow: def.rows[0],
                      })
                    }
                  />
                );
              })}
            </div>
            {pendingChoice.type === 'medic_revive' && (
              <button
                className="btn-gwent"
                style={{ marginTop: 14 }}
                onClick={() => sendGameAction({ type: 'RESOLVE_CHOICE', skip: true })}
              >
                Skip Revival
              </button>
            )}
          </div>
        </div>
      )}

      {/* 4. Emhyr Emperor Revealed Cards Banner */}
      {me.revealedOpponentCards && me.revealedOpponentCards.length > 0 && (
        <div
          style={{
            position: 'fixed',
            bottom: 140,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 45,
          }}
        >
          <div className="panel-wood" style={{ padding: '12px 16px', textAlign: 'center', borderColor: '#fde047' }}>
            <div className="font-display" style={{ fontSize: '0.76rem', color: 'var(--gold-bright)', marginBottom: 8 }}>
              REVEALED FROM {opponent.name.toUpperCase()}&apos;S HAND
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
              {me.revealedOpponentCards.map((c) => (
                <GwentCard key={c.instanceId} card={getCardDef(c.definitionId)} size="hand" />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 5. Graveyard Modal */}
      {graveyardModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(8,5,3,0.82)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 60,
          }}
          onClick={() => setGraveyardModal(null)}
        >
          <div
            className="panel-wood"
            style={{ padding: 22, maxWidth: 780, width: '90vw' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 className="font-display" style={{ color: 'var(--gold-bright)' }}>{graveyardModal.title}</h3>
              <button className="btn-gwent" style={{ padding: 6 }} onClick={() => setGraveyardModal(null)}>
                <X size={16} />
              </button>
            </div>
            {graveyardModal.cards.length === 0 ? (
              <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 24 }}>Discard pile is empty.</div>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, maxHeight: '60vh', overflowY: 'auto' }}>
                {graveyardModal.cards.map((c) => (
                  <GwentCard key={c.instanceId} card={getCardDef(c.definitionId)} size="deck" />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 6. Confirm Forfeit Modal */}
      {confirmForfeit && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(8,5,3,0.82)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 65,
          }}
        >
          <div className="panel-wood" style={{ padding: 24, maxWidth: 380, textAlign: 'center' }}>
            <h3 className="font-display" style={{ color: 'var(--gold-bright)', marginBottom: 8 }}>Forfeit Match?</h3>
            <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', marginBottom: 18 }}>
              You will immediately concede this game to {opponent.name}.
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="btn-gwent" style={{ flex: 1 }} onClick={() => setConfirmForfeit(false)}>
                Cancel
              </button>
              <button
                className="btn-gwent btn-gwent-danger"
                style={{ flex: 1 }}
                onClick={() => {
                  setConfirmForfeit(false);
                  sendGameAction({ type: 'FORFEIT' });
                }}
              >
                Forfeit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. Match Over Victory / Defeat Modal */}
      {phase === 'game_over' && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(8,5,3,0.88)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 70,
          }}
        >
          <div className="panel-wood" style={{ padding: '28px 34px', maxWidth: 500, width: '92vw', textAlign: 'center', borderColor: '#fde047' }}>
            <Trophy
              size={52}
              color={gameView.winnerId === me.id ? '#fde047' : '#9ca3af'}
              style={{ marginBottom: 10 }}
            />
            <h2
              className="font-display"
              style={{
                fontSize: '2rem',
                color: gameView.winnerId === me.id ? '#fde047' : gameView.winnerId === null ? '#e5e7eb' : '#f87171',
                marginBottom: 8,
              }}
            >
              {gameView.winnerId === me.id
                ? 'VICTORY!'
                : gameView.winnerId === null
                  ? 'DRAW'
                  : 'DEFEAT'}
            </h2>

            {/* Round History Table */}
            <div style={{ margin: '18px 0', border: '1px solid var(--border-brass)', borderRadius: 4, overflow: 'hidden' }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 80px 80px',
                  padding: '8px 12px',
                  background: 'rgba(184,139,50,0.18)',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  color: 'var(--gold-bright)',
                }}
              >
                <span style={{ textAlign: 'left' }}>Round</span>
                <span>{me.name}</span>
                <span>{opponent.name}</span>
              </div>
              {gameView.roundHistory.map((r) => (
                <div
                  key={r.roundNumber}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 80px 80px',
                    padding: '7px 12px',
                    fontSize: '0.84rem',
                    borderTop: '1px solid rgba(255,255,255,0.06)',
                  }}
                >
                  <span style={{ textAlign: 'left', color: 'var(--text-muted)' }}>Round {r.roundNumber}</span>
                  <strong style={{ color: r.winnerId === me.id ? '#4ade80' : 'var(--text-light)' }}>
                    {r.scores[me.id] ?? 0}
                  </strong>
                  <strong style={{ color: r.winnerId === opponent.id ? '#4ade80' : 'var(--text-light)' }}>
                    {r.scores[opponent.id] ?? 0}
                  </strong>
                </div>
              ))}
            </div>

            {rematchOfferedBy && (
              <div style={{ fontSize: '0.84rem', color: '#4ade80', marginBottom: 12 }}>
                {rematchOfferedBy} wants a rematch!
              </div>
            )}

            <div style={{ display: 'flex', gap: 12 }}>
              <button className="btn-gwent btn-gwent-primary" style={{ flex: 1 }} onClick={requestRematch}>
                <RotateCcw size={16} /> Rematch
              </button>
              <button className="btn-gwent" style={{ flex: 1 }} onClick={exitMatchToMenu}>
                Main Menu
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </div>
  );
};

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Flag, MessageSquare, Music, RotateCcw, ScrollText, Send, Volume2, VolumeX, X } from 'lucide-react';
import { FACTIONS, getCardDef, LEADERS } from '@gwent/shared';
import type {
  CardDefinition,
  CardInstance,
  ClientGameView,
  CombatRow,
  RowState,
} from '@gwent/shared';
import { useGameStore } from '../store/useGameStore';
import {
  FACTION_ASSETS,
  getCardLgSrc,
  getLeaderLgSrc,
  getLeaderSmSrc,
} from '../assets/cardAssets';
import { GwentCard, getAbilityDescription } from './GwentCard';
import { soundManager } from '../audio/soundManager';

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

interface BannerNotification {
  id: number;
  icon: string;
  text: string;
}

/** Exact vertical % positions matching the 6 carved rows in /img/board.jpg (1920x1080) */
const ROW_TOP_PCT: Record<string, number> = {
  opp_siege: 1.4,
  opp_ranged: 14.3,
  opp_melee: 27.1,
  me_melee: 40.8,
  me_ranged: 53.6,
  me_siege: 66.5,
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
  const [hoveredLeaderId, setHoveredLeaderId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'log' | 'chat'>('log');
  const [chatInput, setChatInput] = useState('');
  const [graveyardModal, setGraveyardModal] = useState<{ title: string; cards: CardInstance[] } | null>(null);
  const [confirmForfeit, setConfirmForfeit] = useState(false);
  const [banner, setBanner] = useState<BannerNotification | null>(null);
  const [musicOn, setMusicOn] = useState(soundManager.isMusicEnabled());
  const [sfxOn, setSfxOn] = useState(soundManager.isSfxEnabled());
  const [medicAgileCard, setMedicAgileCard] = useState<CardInstance | null>(null);
  const [dismissedRevealedKey, setDismissedRevealedKey] = useState<string | null>(null);

  const prevRoundRef = useRef<number>(1);
  const prevTurnOwnerRef = useRef<string | null>(null);
  const prevPhaseRef = useRef<string | null>(null);
  const prevOppPassedRef = useRef<boolean>(false);
  const bannerTimerRef = useRef<number | null>(null);

  const showBanner = (icon: string, text: string) => {
    const id = Date.now() + Math.random();
    setBanner({ id, icon, text });
    if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => {
      setBanner((curr) => (curr?.id === id ? null : curr));
      bannerTimerRef.current = null;
    }, 1750);
  };

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    };
  }, []);

  // Trigger authentic Witcher 3 center-screen banners on phase/round/turn transitions
  // (SFX is triggered centrally in useGameStore from perspective-aware view.lastSfx to avoid double audio)
  useEffect(() => {
    if (!gameView) return;
    const { phase, roundNumber, activePlayerId, me, opponent, roundHistory } = gameView;

    if (prevPhaseRef.current !== 'playing' && phase === 'playing') {
      soundManager.playSfx('round1_start');
      showBanner('/img/icons/notif_round_start.png', `Round ${roundNumber} Start`);
    } else if (roundNumber > prevRoundRef.current) {
      const lastRound = roundHistory[roundHistory.length - 1];
      if (lastRound) {
        if (lastRound.winnerId === me.id) {
          showBanner('/img/icons/notif_win_round.png', 'You won the round!');
        } else if (lastRound.winnerId === opponent.id) {
          showBanner('/img/icons/notif_lose_round.png', 'Your opponent won the round');
        } else {
          showBanner('/img/icons/notif_draw_round.png', 'The round ended in a draw');
        }
      }
    } else if (opponent.passed && !prevOppPassedRef.current && phase === 'playing') {
      showBanner('/img/icons/notif_round_passed.png', `${opponent.name} has passed`);
    } else if (
      phase === 'playing' &&
      prevTurnOwnerRef.current &&
      prevTurnOwnerRef.current !== activePlayerId &&
      activePlayerId === me.id
    ) {
      showBanner('/img/icons/notif_me_turn.png', 'Your turn!');
    }

    prevRoundRef.current = roundNumber;
    prevTurnOwnerRef.current = activePlayerId;
    prevPhaseRef.current = phase;
    prevOppPassedRef.current = opponent.passed;
  }, [gameView]);

  // All hooks MUST run unconditionally before early return (Rules of Hooks)
  const selectedCard = useMemo(
    () => (gameView?.me.hand ?? []).find((c) => c.instanceId === selectedCardId) ?? null,
    [gameView?.me.hand, selectedCardId],
  );

  const isMyTurn = Boolean(
    gameView &&
      gameView.phase === 'playing' &&
      gameView.activePlayerId === gameView.me.id &&
      !gameView.me.passed &&
      !gameView.pendingChoice,
  );

  useEffect(() => {
    if (!isMyTurn) setSelectedCardId(null);
  }, [isMyTurn]);

  const currentPendingChoice = gameView?.pendingChoice ?? null;
  useEffect(() => {
    if (!currentPendingChoice || currentPendingChoice.type !== 'medic_revive') {
      setMedicAgileCard(null);
    }
  }, [currentPendingChoice]);

  if (!gameView) return null;

  const { me, opponent, phase, weather, pendingChoice, scores } = gameView;
  const selectedDef = selectedCard ? getCardDef(selectedCard.definitionId) : null;

  const myLeader = LEADERS[me.leaderId];
  const oppLeader = LEADERS[opponent.leaderId];
  const canUseLeader = isMyTurn && !me.leaderUsed && !me.leaderDisabled && !myLeader?.passive;

  const isSelectingDecoyTarget =
    selectedDef?.ability === 'decoy' || pendingChoice?.type === 'decoy_target';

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

    soundManager.playSfx('ui_card');
    setSelectedCardId(card.instanceId);
  };

  const handleRowClick = (isOppRow: boolean, rowName: CombatRow) => {
    if (!isMyTurn || !selectedCard || !selectedDef) return;

    if (selectedDef.type === 'weather' || selectedDef.ability === 'scorch_board') {
      sendGameAction({ type: 'PLAY_CARD', cardInstanceId: selectedCard.instanceId });
      setSelectedCardId(null);
      return;
    }

    if (selectedDef.ability === 'spy' && isOppRow && selectedDef.rows.includes(rowName)) {
      sendGameAction({
        type: 'PLAY_CARD',
        cardInstanceId: selectedCard.instanceId,
        targetRow: rowName,
      });
      setSelectedCardId(null);
      return;
    }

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

  const sortedHand = [...me.hand].sort((a, b) => {
    const da = getCardDef(a.definitionId);
    const db = getCardDef(b.definitionId);
    if (da.type !== db.type) return da.type === 'unit' ? -1 : 1;
    return db.strength - da.strength || da.name.localeCompare(db.name);
  });

  const renderCombatRow = (
    isOppRow: boolean,
    rowName: CombatRow,
    rowState: RowState,
    rowScore: number,
  ) => {
    const key = `${isOppRow ? 'opp' : 'me'}_${rowName}`;
    const topPct = ROW_TOP_PCT[key]!;

    const isWeathered =
      (rowName === 'melee' && weather.frost) ||
      (rowName === 'ranged' && weather.fog) ||
      (rowName === 'siege' && weather.rain);

    const weatherOverlayClass =
      rowName === 'melee' && weather.frost
        ? 'row-weather-frost'
        : rowName === 'ranged' && weather.fog
          ? 'row-weather-fog'
          : rowName === 'siege' && weather.rain
            ? 'row-weather-rain'
            : '';

    const isSpyTarget =
      isOppRow && isMyTurn && selectedDef?.ability === 'spy' && selectedDef.rows.includes(rowName);
    const isFriendlyTarget =
      !isOppRow && isMyTurn && selectedDef?.ability !== 'spy' && validRows.includes(rowName);
    const isClickableRow = isSpyTarget || isFriendlyTarget;

    const unitCount = rowState.units.length;
    const overlapPx = unitCount > 9 ? -18 : unitCount > 7 ? -10 : 3;

    return (
      <div
        key={key}
        role={isClickableRow ? 'button' : undefined}
        tabIndex={isClickableRow ? 0 : undefined}
        aria-label={`${isOppRow ? 'Opponent' : 'Your'} ${rowName} row, score ${rowScore}`}
        onClick={() => handleRowClick(isOppRow, rowName)}
        onKeyDown={(e) => {
          if (isClickableRow && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            handleRowClick(isOppRow, rowName);
          }
        }}
        style={{
          position: 'absolute',
          top: `${topPct}%`,
          left: '26.5%',
          width: '52.5%',
          height: '12.1%',
          zIndex: isClickableRow ? 10 : 4,
        }}
      >
        {/* Row Score Number (aligned dead-center over board.jpg silver/gold circle) */}
        <div
          style={{
            position: 'absolute',
            left: '0%',
            top: '5%',
            width: '5.3%',
            height: '62%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontFamily: "'Arial Narrow', 'Inter', sans-serif",
            fontWeight: 800,
            fontSize: 'clamp(12px, 2.17cqh, 24px)',
            color: '#111111',
            textShadow: '0 0 6px rgba(255,255,255,0.85)',
            pointerEvents: 'none',
            zIndex: 6,
          }}
        >
          {rowScore}
        </div>

        {/* Carved Commander's Horn Slot */}
        <div
          className={isClickableRow && selectedDef?.ability === 'commanders_horn' ? 'gwent-row-selectable' : ''}
          style={{
            position: 'absolute',
            left: '5.5%',
            top: '4%',
            width: '13.6%',
            height: '92%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '2px',
            zIndex: 5,
          }}
        >
          {rowState.hornActive && (
            <GwentCard
              card={getCardDef(rowState.hornCard?.definitionId ?? 'special_horn')}
              variant="board"
              onHover={setHoveredCard}
            />
          )}
        </div>

        {/* Carved Unit Cards Track */}
        <div
          className={isClickableRow && selectedDef?.ability !== 'commanders_horn' ? 'gwent-row-selectable' : ''}
          style={{
            position: 'absolute',
            left: '19.8%',
            top: '4%',
            width: '79.6%',
            height: '92%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '2px 8px',
            overflow: 'visible',
            zIndex: 5,
          }}
        >
          <AnimatePresence>
            {rowState.units.map((u, idx) => {
              const def = getCardDef(u.definitionId);
              const eff = computeEffectiveStrength(gameView, isOppRow, rowName, u);
              const isDecoyCandidate =
                !isOppRow && isSelectingDecoyTarget && def.type === 'unit' && !def.isHero;
              return (
                <div
                  key={u.instanceId}
                  style={{
                    height: '96%',
                    marginLeft: idx === 0 ? 0 : overlapPx,
                    zIndex: idx + 1,
                  }}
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
                    variant="board"
                    highlighted={isDecoyCandidate}
                    onHover={setHoveredCard}
                  />
                </div>
              );
            })}
          </AnimatePresence>
        </div>

        {/* Real Witcher 3 Weather Row Overlay */}
        {isWeathered && (
          <div
            className={weatherOverlayClass}
            style={{
              position: 'absolute',
              left: '5.6%',
              top: '0%',
              width: '94%',
              height: '100%',
              pointerEvents: 'none',
              zIndex: 8,
            }}
          />
        )}
      </div>
    );
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    sendChat(chatInput);
    setChatInput('');
  };

  const previewCard = hoveredCard ?? selectedDef;
  const previewAbility = previewCard ? getAbilityDescription(previewCard) : null;
  const previewLeader = hoveredLeaderId ? LEADERS[hoveredLeaderId] : null;

  return (
    <div className="gwent-board-viewport">
      <div className="gwent-board-stage">
        {/* ===================== TOP-LEFT UTILITY CONTROLS ===================== */}
        <div
          style={{
            position: 'absolute',
            top: '1.2%',
            left: '1%',
            display: 'flex',
            gap: 6,
            zIndex: 40,
          }}
        >
          <button
            className="btn-gwent"
            style={{ padding: '5px 9px', fontSize: '0.7rem' }}
            title="Forfeit / Exit"
            aria-label="Forfeit match"
            onClick={() => setConfirmForfeit(true)}
          >
            <Flag size={13} />
          </button>
          <button
            className="btn-gwent"
            style={{ padding: '5px 8px' }}
            title={musicOn ? 'Mute Music' : 'Play Tavern Music'}
            aria-label={musicOn ? 'Mute Music' : 'Play Tavern Music'}
            onClick={() => setMusicOn(soundManager.toggleMusic())}
          >
            <Music size={13} style={{ opacity: musicOn ? 1 : 0.4 }} />
          </button>
          <button
            className="btn-gwent"
            style={{ padding: '5px 8px' }}
            title={sfxOn ? 'Mute SFX' : 'Enable SFX'}
            aria-label={sfxOn ? 'Mute SFX' : 'Enable SFX'}
            onClick={() => setSfxOn(soundManager.toggleSfx())}
          >
            {sfxOn ? <Volume2 size={13} /> : <VolumeX size={13} style={{ opacity: 0.45 }} />}
          </button>
          <button
            className="btn-gwent"
            style={{ padding: '5px 9px', fontSize: '0.7rem' }}
            onClick={() => setDrawerOpen((v) => !v)}
          >
            {isAiMatch ? <ScrollText size={13} /> : <MessageSquare size={13} />}
            <span>{isAiMatch ? 'Log' : `Log / Chat${chat.length ? ` (${chat.length})` : ''}`}</span>
          </button>
        </div>

        {/* ===================== LEFT PANEL: LEADERS, HUDs, WEATHER, PASS ===================== */}

        {/* Opponent Leader Slot */}
        <div
          style={{
            position: 'absolute',
            top: '7.6%',
            left: '7.1%',
            width: '5.5%',
            height: '12.6%',
            zIndex: 10,
          }}
          onMouseEnter={() => setHoveredLeaderId(opponent.leaderId)}
          onMouseLeave={() => setHoveredLeaderId(null)}
        >
          <img
            src={getLeaderSmSrc(opponent.leaderId)}
            alt={oppLeader?.name}
            draggable={false}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              borderRadius: 5,
              opacity: opponent.leaderUsed || opponent.leaderDisabled ? 0.45 : 1,
              filter: opponent.leaderUsed || opponent.leaderDisabled ? 'grayscale(0.75)' : 'none',
              boxShadow: '0 3px 10px rgba(0,0,0,0.85)',
            }}
          />
          {!opponent.leaderUsed && !opponent.leaderDisabled && (
            <img
              src="/img/icons/icon_leader_active.png"
              alt="Ready"
              style={{
                position: 'absolute',
                right: '-44%',
                top: '32%',
                width: '36%',
                pointerEvents: 'none',
              }}
            />
          )}
        </div>

        {/* Opponent Stats HUD */}
        <div
          className={gameView.activePlayerId === opponent.id && phase === 'playing' ? 'hud-active-turn' : ''}
          style={{
            position: 'absolute',
            top: '24.2%',
            left: '0%',
            width: '23.4%',
            height: '12.6%',
            background: 'rgba(12, 10, 8, 0.72)',
            zIndex: 10,
          }}
        >
          {/* Portrait + Border + Faction Shield */}
          <div
            style={{
              position: 'absolute',
              left: '27%',
              top: '10%',
              height: '80%',
              aspectRatio: '1 / 1',
              background: "url('/img/icons/profile.png') center / contain no-repeat",
              borderRadius: '50%',
            }}
          >
            <img
              src="/img/icons/icon_player_border.png"
              alt=""
              style={{ position: 'absolute', inset: '-10%', width: '120%', height: '120%', objectFit: 'contain' }}
            />
            <img
              src={FACTION_ASSETS[opponent.faction].shield}
              alt={FACTIONS[opponent.faction].name}
              style={{ position: 'absolute', left: '-14%', top: '-4%', width: '48%', height: '48%', objectFit: 'contain' }}
            />
          </div>

          {/* Name & Faction */}
          <div
            className="font-display"
            style={{
              position: 'absolute',
              left: '50%',
              top: '10%',
              width: '43%',
              fontSize: 'clamp(9px, 0.94cqw, 15px)',
              fontWeight: 700,
              color: '#f5d782',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {opponent.name}
          </div>
          <div
            style={{
              position: 'absolute',
              left: '52%',
              top: '30%',
              width: '40%',
              fontSize: 'clamp(9px, 0.85cqw, 13px)',
              color: '#c9b38c',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {FACTIONS[opponent.faction].name}
          </div>

          {/* Hand Count */}
          <div
            style={{
              position: 'absolute',
              left: '52%',
              top: '57%',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 'clamp(11px, 1.35cqw, 22px)',
              fontWeight: 800,
              color: '#f5d782',
            }}
          >
            <img src="/img/icons/icon_card_count.png" alt="Cards" style={{ height: 'clamp(14px, 1.8cqw, 28px)' }} />
            {opponent.handCount}
          </div>

          {/* 2 Ruby Gems */}
          <div style={{ position: 'absolute', left: '70%', top: '57%', display: 'flex', gap: 4 }}>
            <img
              src={opponent.gems >= 2 ? '/img/icons/icon_gem_on.png' : '/img/icons/icon_gem_off.png'}
              alt="Gem"
              style={{ height: 'clamp(15px, 2cqw, 30px)' }}
            />
            <img
              src={opponent.gems >= 1 ? '/img/icons/icon_gem_on.png' : '/img/icons/icon_gem_off.png'}
              alt="Gem"
              style={{ height: 'clamp(15px, 2cqw, 30px)' }}
            />
          </div>

          {/* Total Score Medal (aligned over board.jpg silver circle) */}
          <div
            style={{
              position: 'absolute',
              left: '93.8%',
              top: '27%',
              width: '14%',
              aspectRatio: '1 / 1',
              background: "url('/img/icons/score_total_op.png') center / contain no-repeat",
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: "'Arial Narrow', 'Inter', sans-serif",
              fontWeight: 800,
              fontSize: 'clamp(13px, 1.9cqw, 30px)',
              color: '#111',
              textShadow: '0 0 6px rgba(255,255,255,0.9)',
            }}
          >
            {scores.opponent.total > scores.me.total && (
              <img
                src="/img/icons/icon_high_score.png"
                alt="Leading"
                style={{
                  position: 'absolute',
                  width: '185%',
                  height: '185%',
                  pointerEvents: 'none',
                }}
              />
            )}
            <span style={{ position: 'relative', zIndex: 2 }}>{scores.opponent.total}</span>
          </div>

          {opponent.passed && (
            <div
              className="font-display"
              style={{
                position: 'absolute',
                left: '86%',
                top: '86%',
                color: '#f5d782',
                fontSize: 'clamp(10px, 1.15cqw, 18px)',
                fontWeight: 700,
                textShadow: '0 2px 6px #000',
              }}
            >
              PASSED
            </div>
          )}
          {!opponentConnected && !isAiMatch && (
            <div style={{ position: 'absolute', left: '52%', bottom: '-18%', fontSize: '0.72rem', color: '#f87171' }}>
              Reconnecting...
            </div>
          )}
        </div>

        {/* Carved Weather Box */}
        <div
          onClick={() => {
            if (isMyTurn && selectedCard && selectedDef?.type === 'weather') {
              sendGameAction({ type: 'PLAY_CARD', cardInstanceId: selectedCard.instanceId });
              setSelectedCardId(null);
            }
          }}
          className={isMyTurn && selectedDef?.type === 'weather' ? 'gwent-row-selectable' : ''}
          style={{
            position: 'absolute',
            top: '41.3%',
            left: '7.4%',
            width: '14.5%',
            height: '12.7%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            padding: '4px 6px',
            zIndex: 10,
          }}
        >
          <AnimatePresence>
            {weather.cards.map((wc) => (
              <div key={wc.instanceId} style={{ height: '94%' }}>
                <GwentCard card={getCardDef(wc.definitionId)} variant="board" onHover={setHoveredCard} />
              </div>
            ))}
          </AnimatePresence>
        </div>

        {/* My Stats HUD */}
        <div
          className={isMyTurn ? 'hud-active-turn' : ''}
          style={{
            position: 'absolute',
            top: '61.7%',
            left: '0%',
            width: '23.4%',
            height: '12.6%',
            background: 'rgba(12, 10, 8, 0.72)',
            zIndex: 10,
          }}
        >
          {/* Portrait + Border + Faction Shield */}
          <div
            style={{
              position: 'absolute',
              left: '27%',
              top: '10%',
              height: '80%',
              aspectRatio: '1 / 1',
              background: "url('/img/icons/profile.png') center / contain no-repeat",
              borderRadius: '50%',
            }}
          >
            <img
              src="/img/icons/icon_player_border.png"
              alt=""
              style={{ position: 'absolute', inset: '-10%', width: '120%', height: '120%', objectFit: 'contain' }}
            />
            <img
              src={FACTION_ASSETS[me.faction].shield}
              alt={FACTIONS[me.faction].name}
              style={{ position: 'absolute', left: '-14%', bottom: '-4%', width: '48%', height: '48%', objectFit: 'contain' }}
            />
          </div>

          {/* Hand Count */}
          <div
            style={{
              position: 'absolute',
              left: '52%',
              top: '15%',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 'clamp(11px, 1.35cqw, 22px)',
              fontWeight: 800,
              color: '#f5d782',
            }}
          >
            <img src="/img/icons/icon_card_count.png" alt="Cards" style={{ height: 'clamp(14px, 1.8cqw, 28px)' }} />
            {me.hand.length}
          </div>

          {/* 2 Ruby Gems */}
          <div style={{ position: 'absolute', left: '70%', top: '14%', display: 'flex', gap: 4 }}>
            <img
              src={me.gems >= 2 ? '/img/icons/icon_gem_on.png' : '/img/icons/icon_gem_off.png'}
              alt="Gem"
              style={{ height: 'clamp(15px, 2cqw, 30px)' }}
            />
            <img
              src={me.gems >= 1 ? '/img/icons/icon_gem_on.png' : '/img/icons/icon_gem_off.png'}
              alt="Gem"
              style={{ height: 'clamp(15px, 2cqw, 30px)' }}
            />
          </div>

          {/* Name & Faction */}
          <div
            className="font-display"
            style={{
              position: 'absolute',
              left: '52%',
              top: '56%',
              width: '40%',
              fontSize: 'clamp(10px, 1.05cqw, 17px)',
              fontWeight: 700,
              color: '#f5d782',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {me.name}
          </div>
          <div
            style={{
              position: 'absolute',
              left: '52%',
              top: '76%',
              width: '40%',
              fontSize: 'clamp(9px, 0.85cqw, 13px)',
              color: '#c9b38c',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {FACTIONS[me.faction].name}
          </div>

          {/* Total Score Medal (aligned over board.jpg golden circle) */}
          <div
            style={{
              position: 'absolute',
              left: '93.8%',
              top: '27%',
              width: '14%',
              aspectRatio: '1 / 1',
              background: "url('/img/icons/score_total_me.png') center / contain no-repeat",
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: "'Arial Narrow', 'Inter', sans-serif",
              fontWeight: 800,
              fontSize: 'clamp(13px, 1.9cqw, 30px)',
              color: '#111',
              textShadow: '0 0 6px rgba(255,255,255,0.9)',
            }}
          >
            {scores.me.total > scores.opponent.total && (
              <img
                src="/img/icons/icon_high_score.png"
                alt="Leading"
                style={{
                  position: 'absolute',
                  width: '185%',
                  height: '185%',
                  pointerEvents: 'none',
                }}
              />
            )}
            <span style={{ position: 'relative', zIndex: 2 }}>{scores.me.total}</span>
          </div>

          {me.passed && (
            <div
              className="font-display"
              style={{
                position: 'absolute',
                left: '86%',
                top: '-18%',
                color: '#f5d782',
                fontSize: 'clamp(10px, 1.15cqw, 18px)',
                fontWeight: 700,
                textShadow: '0 2px 6px #000',
              }}
            >
              PASSED
            </div>
          )}
        </div>

        {/* My Leader Slot (Clickable!) */}
        <button
          disabled={!canUseLeader}
          onClick={() => {
            setSelectedCardId(null);
            sendGameAction({ type: 'USE_LEADER' });
          }}
          onMouseEnter={() => setHoveredLeaderId(me.leaderId)}
          onMouseLeave={() => setHoveredLeaderId(null)}
          style={{
            position: 'absolute',
            top: '77.5%',
            left: '7.1%',
            width: '5.5%',
            height: '12.6%',
            padding: 0,
            border: canUseLeader ? '2px solid #fde047' : 'none',
            borderRadius: 6,
            background: 'transparent',
            cursor: canUseLeader ? 'pointer' : 'default',
            boxShadow: canUseLeader ? '0 0 16px rgba(253, 224, 71, 0.7)' : '0 3px 10px rgba(0,0,0,0.85)',
            zIndex: 10,
          }}
        >
          <img
            src={getLeaderSmSrc(me.leaderId)}
            alt={myLeader?.name}
            draggable={false}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              borderRadius: 5,
              opacity: me.leaderUsed || me.leaderDisabled ? 0.45 : 1,
              filter: me.leaderUsed || me.leaderDisabled ? 'grayscale(0.75)' : 'none',
            }}
          />
          {!me.leaderUsed && !me.leaderDisabled && (
            <img
              src="/img/icons/icon_leader_active.png"
              alt="Ready"
              style={{
                position: 'absolute',
                right: '-44%',
                top: '32%',
                width: '36%',
                pointerEvents: 'none',
              }}
            />
          )}
        </button>

        {/* Pass Round Button */}
        <button
          className="btn-gwent btn-gwent-primary"
          disabled={!isMyTurn}
          onClick={() => {
            setSelectedCardId(null);
            sendGameAction({ type: 'PASS' });
          }}
          style={{
            position: 'absolute',
            top: '81.2%',
            left: '15.2%',
            width: '7.4%',
            height: '5.4%',
            padding: 0,
            fontSize: 'clamp(10px, 1.15cqw, 18px)',
            zIndex: 12,
          }}
        >
          Pass
        </button>

        {/* ===================== CENTER: 6 COMBAT ROWS ===================== */}
        {renderCombatRow(true, 'siege', opponent.board.siege, scores.opponent.siege)}
        {renderCombatRow(true, 'ranged', opponent.board.ranged, scores.opponent.ranged)}
        {renderCombatRow(true, 'melee', opponent.board.melee, scores.opponent.melee)}

        {renderCombatRow(false, 'melee', me.board.melee, scores.me.melee)}
        {renderCombatRow(false, 'ranged', me.board.ranged, scores.me.ranged)}
        {renderCombatRow(false, 'siege', me.board.siege, scores.me.siege)}

        {/* ===================== BOTTOM GOLDEN HAND TRAY ===================== */}
        <div
          style={{
            position: 'absolute',
            top: '78.2%',
            left: '30.2%',
            width: '48.6%',
            height: '12.2%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 15,
            overflow: 'visible',
          }}
        >
          <AnimatePresence>
            {sortedHand.map((card, idx) => {
              const overlap = sortedHand.length > 10 ? -16 : sortedHand.length > 8 ? -8 : 3;
              return (
                <div
                  key={card.instanceId}
                  style={{
                    height: '96%',
                    marginLeft: idx === 0 ? 0 : overlap,
                    zIndex: selectedCardId === card.instanceId ? 40 : idx + 1,
                  }}
                >
                  <GwentCard
                    card={getCardDef(card.definitionId)}
                    variant="hand"
                    selected={selectedCardId === card.instanceId}
                    disabled={!isMyTurn}
                    onClick={() => handleHandCardClick(card)}
                    onHover={setHoveredCard}
                  />
                </div>
              );
            })}
          </AnimatePresence>
        </div>

        {/* Helpful Action Prompt at Bottom Center (hidden on Game Over so it never bleeds through) */}
        {phase !== 'game_over' && (
          <div
            style={{
              position: 'absolute',
              bottom: '1.2%',
              left: '30.2%',
              width: '48.6%',
              textAlign: 'center',
              fontSize: 'clamp(10px, 0.95cqw, 14px)',
              color: isMyTurn ? '#f5d782' : '#a89574',
              textShadow: '0 2px 6px #000',
              pointerEvents: 'none',
              zIndex: 12,
            }}
          >
            {selectedDef
              ? selectedDef.ability === 'decoy'
                ? 'Click a highlighted non-hero unit on your board to swap with Decoy'
                : selectedDef.type === 'weather' || selectedDef.ability === 'scorch_board'
                  ? `Click ${selectedDef.name} again (or the Weather box / board) to play`
                  : selectedDef.ability === 'spy'
                    ? `Click opponent's highlighted row to deploy ${selectedDef.name}`
                    : selectedDef.type === 'unit' && selectedDef.rows.length > 1
                      ? `Agile unit — click a highlighted row (Close Combat or Ranged) to deploy ${selectedDef.name}`
                      : `Click a highlighted row to play ${selectedDef.name} (or click card again)`
              : gameView.opponentChoosing
                ? `${opponent.name} is choosing...`
                : isMyTurn
                  ? `Round ${gameView.roundNumber} • Your Turn — Select a card, use your Leader, or Pass`
                  : `Round ${gameView.roundNumber} • Waiting for ${opponent.name}...`}
          </div>
        )}

        {/* ===================== RIGHT PANEL: DISCARD PILES, DECK STACKS & CARD PREVIEW ===================== */}

        {/* Opponent Discard Pile */}
        <button
          onClick={() => setGraveyardModal({ title: `${opponent.name}'s Discard Pile`, cards: opponent.graveyard })}
          style={{
            position: 'absolute',
            top: '6.8%',
            left: '80.5%',
            width: '5.5%',
            height: '13.1%',
            padding: 0,
            border: 'none',
            background: 'transparent',
            cursor: opponent.graveyard.length > 0 ? 'pointer' : 'default',
            zIndex: 10,
          }}
          title={`Opponent Discard (${opponent.graveyard.length})`}
        >
          {opponent.graveyard.length > 0 && (
            <GwentCard
              card={getCardDef(opponent.graveyard[opponent.graveyard.length - 1]!.definitionId)}
              variant="board"
            />
          )}
          <div
            style={{
              position: 'absolute',
              bottom: 3,
              right: 3,
              padding: '1px 5px',
              borderRadius: 3,
              background: 'rgba(10, 8, 5, 0.86)',
              color: '#f5d782',
              fontSize: 'clamp(9px, 0.9cqw, 14px)',
              fontWeight: 700,
            }}
          >
            {opponent.graveyard.length}
          </div>
        </button>

        {/* Opponent Deck Stack */}
        <div
          style={{
            position: 'absolute',
            top: '6.8%',
            left: '89.7%',
            width: '5.5%',
            height: '13.1%',
            zIndex: 10,
          }}
          title={`Opponent Deck (${opponent.deckCount})`}
        >
          {opponent.deckCount > 0 && (
            <img
              src={FACTION_ASSETS[opponent.faction].back}
              alt="Opponent Deck"
              draggable={false}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                borderRadius: 5,
                boxShadow: '-3px -3px 0 rgba(0,0,0,0.6), 0 4px 12px rgba(0,0,0,0.85)',
              }}
            />
          )}
          <div
            style={{
              position: 'absolute',
              bottom: '8%',
              left: '50%',
              transform: 'translateX(-50%)',
              padding: '1px 8px',
              borderRadius: 3,
              background: 'rgba(10, 8, 5, 0.88)',
              color: '#f5d782',
              fontSize: 'clamp(10px, 1.05cqw, 16px)',
              fontWeight: 800,
            }}
          >
            {opponent.deckCount}
          </div>
        </div>

        {/* High-Res Official Witcher 3 Card Preview on Right Side (Hover / Selected) */}
        <AnimatePresence mode="wait">
          {(previewCard || previewLeader) && (
            <motion.div
              key={previewCard?.id ?? previewLeader?.id}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.12 }}
              style={{
                position: 'absolute',
                top: '20.4%',
                left: '82.2%',
                width: '11.8%',
                pointerEvents: 'none',
                zIndex: 35,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <img
                src={previewCard ? getCardLgSrc(previewCard.id) : getLeaderLgSrc(previewLeader!.id)}
                alt={previewCard?.name ?? previewLeader?.name}
                style={{
                  width: '100%',
                  aspectRatio: '410 / 775',
                  objectFit: 'cover',
                  borderRadius: 9,
                  boxShadow: '0 10px 30px rgba(0,0,0,0.92), 0 0 1px rgba(255,215,100,0.45)',
                }}
              />
              {(previewAbility || previewLeader) && (
                <div
                  style={{
                    width: '122%',
                    padding: '4px 8px',
                    background: '#100b07',
                    borderTop: '1px solid rgba(218, 165, 32, 0.5)',
                    borderBottom: '1px solid rgba(218, 165, 32, 0.5)',
                    textAlign: 'center',
                  }}
                >
                  <div
                    className="font-display"
                    style={{
                      fontSize: 'clamp(8px, 0.78cqw, 12px)',
                      color: '#f5d782',
                      fontWeight: 700,
                      marginBottom: 1,
                    }}
                  >
                    {previewAbility ? previewAbility.title : `${previewLeader!.name} — ${previewLeader!.title}`}
                  </div>
                  <div style={{ fontSize: 'clamp(7.5px, 0.68cqw, 11px)', color: '#d6c3a1', lineHeight: 1.24 }}>
                    {previewAbility ? previewAbility.text : previewLeader!.description}
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* My Discard Pile */}
        <button
          onClick={() => setGraveyardModal({ title: 'Your Discard Pile', cards: me.graveyard })}
          style={{
            position: 'absolute',
            top: '76.5%',
            left: '80.5%',
            width: '5.5%',
            height: '13.1%',
            padding: 0,
            border: 'none',
            background: 'transparent',
            cursor: me.graveyard.length > 0 ? 'pointer' : 'default',
            zIndex: 10,
          }}
          title={`Your Discard (${me.graveyard.length})`}
        >
          {me.graveyard.length > 0 && (
            <GwentCard
              card={getCardDef(me.graveyard[me.graveyard.length - 1]!.definitionId)}
              variant="board"
            />
          )}
          <div
            style={{
              position: 'absolute',
              bottom: 3,
              right: 3,
              padding: '1px 5px',
              borderRadius: 3,
              background: 'rgba(10, 8, 5, 0.86)',
              color: '#f5d782',
              fontSize: 'clamp(9px, 0.9cqw, 14px)',
              fontWeight: 700,
            }}
          >
            {me.graveyard.length}
          </div>
        </button>

        {/* My Deck Stack */}
        <div
          style={{
            position: 'absolute',
            top: '76.5%',
            left: '89.7%',
            width: '5.5%',
            height: '13.1%',
            zIndex: 10,
          }}
          title={`Your Deck (${me.deck.length})`}
        >
          {me.deck.length > 0 && (
            <img
              src={FACTION_ASSETS[me.faction].back}
              alt="Your Deck"
              draggable={false}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                borderRadius: 5,
                boxShadow: '-3px -3px 0 rgba(0,0,0,0.6), 0 4px 12px rgba(0,0,0,0.85)',
              }}
            />
          )}
          <div
            style={{
              position: 'absolute',
              bottom: '8%',
              left: '50%',
              transform: 'translateX(-50%)',
              padding: '1px 8px',
              borderRadius: 3,
              background: 'rgba(10, 8, 5, 0.88)',
              color: '#f5d782',
              fontSize: 'clamp(10px, 1.05cqw, 16px)',
              fontWeight: 800,
            }}
          >
            {me.deck.length}
          </div>
        </div>

        {/* ===================== AUTHENTIC WITCHER 3 CENTER BANNER ===================== */}
        <AnimatePresence>
          {banner && (
            <motion.div
              key={banner.id}
              initial={{ opacity: 0, scaleY: 0.7 }}
              animate={{ opacity: 1, scaleY: 1 }}
              exit={{ opacity: 0, scaleY: 0.7 }}
              transition={{ duration: 0.22 }}
              style={{
                position: 'absolute',
                top: '42%',
                left: 0,
                width: '100%',
                height: '15%',
                background: 'linear-gradient(90deg, transparent 0%, rgba(8,6,4,0.94) 18%, rgba(8,6,4,0.94) 82%, transparent 100%)',
                borderTop: '1px solid rgba(218, 165, 32, 0.45)',
                borderBottom: '1px solid rgba(218, 165, 32, 0.45)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 20,
                pointerEvents: 'none',
                zIndex: 75,
              }}
            >
              <img
                src={banner.icon}
                alt=""
                style={{ height: '165%', objectFit: 'contain', filter: 'drop-shadow(0 4px 14px rgba(0,0,0,0.9))' }}
              />
              <div
                className="font-display"
                style={{
                  fontSize: 'clamp(16px, 2.1cqw, 36px)',
                  fontWeight: 700,
                  color: '#f0cf7b',
                  letterSpacing: '0.06em',
                  textShadow: '0 2px 10px #000',
                }}
              >
                {banner.text}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ===================== FLOATING LOG / CHAT DRAWER ===================== */}
        <AnimatePresence>
          {drawerOpen && (
            <motion.div
              initial={{ opacity: 0, x: -24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              className="panel-solid"
              style={{
                position: 'absolute',
                top: '7%',
                left: '1%',
                width: 290,
                height: '58%',
                zIndex: 60,
                padding: 12,
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    className={`btn-gwent ${drawerTab === 'log' ? 'btn-gwent-primary' : ''}`}
                    style={{ padding: '4px 10px', fontSize: '0.7rem' }}
                    onClick={() => setDrawerTab('log')}
                  >
                    Battle Log
                  </button>
                  {!isAiMatch && (
                    <button
                      className={`btn-gwent ${drawerTab === 'chat' ? 'btn-gwent-primary' : ''}`}
                      style={{ padding: '4px 10px', fontSize: '0.7rem' }}
                      onClick={() => setDrawerTab('chat')}
                    >
                      Chat ({chat.length})
                    </button>
                  )}
                </div>
                <button className="btn-gwent" style={{ padding: 4 }} aria-label="Close drawer" onClick={() => setDrawerOpen(false)}>
                  <X size={13} />
                </button>
              </div>

              {drawerTab === 'log' ? (
                <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {[...gameView.log].reverse().map((entry) => (
                    <div
                      key={entry.id}
                      style={{
                        fontSize: '0.75rem',
                        lineHeight: 1.35,
                        color: entry.playerId === me.id ? '#fde68a' : 'var(--text-muted)',
                        borderBottom: '1px solid rgba(255,255,255,0.06)',
                        paddingBottom: 4,
                      }}
                    >
                      {entry.message}
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
                    {chat.map((m) => (
                      <div key={m.id} style={{ fontSize: '0.78rem', lineHeight: 1.35 }}>
                        <strong style={{ color: m.senderId === me.id ? '#fde047' : '#93c5fd' }}>
                          {m.senderName}:
                        </strong>{' '}
                        {m.text}
                      </div>
                    ))}
                  </div>
                  <form onSubmit={handleSendChat} style={{ display: 'flex', gap: 6 }}>
                    <input
                      className="input-gwent"
                      style={{ flex: 1, padding: '6px 8px', fontSize: '0.78rem', minWidth: 0 }}
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Type message..."
                      maxLength={200}
                    />
                    <button type="submit" className="btn-gwent" style={{ padding: '6px 9px' }} aria-label="Send chat message">
                      <Send size={13} />
                    </button>
                  </form>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* ===================== MODALS: COIN FLIP, MULLIGAN, MEDIC, GRAVEYARD, END SCREEN ===================== */}

        {/* 1. Scoia'tael Initiative Modal */}
        {phase === 'coin_flip_choice' && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(6, 4, 3, 0.88)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 80,
            }}
          >
            <div className="panel-wood" style={{ padding: '28px 36px', textAlign: 'center', maxWidth: 460 }}>
              <img src="/img/icons/notif_scoiatael.png" alt="" style={{ height: 84, marginBottom: 10 }} />
              <h2 className="font-display" style={{ color: 'var(--gold-bright)', marginBottom: 10 }}>
                Scoia&apos;tael Faction Perk
              </h2>
              {gameView.coinFlipChooserId === me.id ? (
                <>
                  <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', marginBottom: 20 }}>
                    You may choose who takes the first turn in this match.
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
                <p style={{ fontSize: '0.92rem', color: 'var(--text-muted)' }}>
                  {opponent.name} is choosing who goes first...
                </p>
              )}
            </div>
          </div>
        )}

        {/* 2. Pre-Game Mulligan Overlay (fits both 10-card and 11-card hands cleanly at any 16:9 size) */}
        {phase === 'mulligan' && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(6, 5, 4, 0.92)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '2.4% 3%',
              gap: '1.5%',
              zIndex: 80,
              overflow: 'hidden',
            }}
          >
            <div style={{ textAlign: 'center', flexShrink: 0 }}>
              <h2
                className="font-display"
                style={{
                  color: '#f0cf7b',
                  fontSize: 'clamp(16px, 1.8cqw, 28px)',
                  marginBottom: 4,
                  textShadow: '0 2px 10px #000',
                }}
              >
                {me.mulliganDone
                  ? `Waiting for ${opponent.name} to finish redrawing...`
                  : `Choose a card to redraw (${me.mulliganRemaining} remaining)`}
              </h2>
              <p style={{ fontSize: 'clamp(11px, 0.95cqw, 14px)', color: 'var(--text-muted)' }}>
                {me.mulliganDone
                  ? 'Your starting hand is ready.'
                  : 'Click any card to swap it back into your deck for a new draw.'}
              </p>
            </div>

            <div
              style={{
                flex: '1 1 auto',
                minHeight: 0,
                width: '100%',
                overflowY: 'auto',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '4px 0',
              }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns:
                    sortedHand.length > 10
                      ? 'repeat(6, minmax(0, 9.5cqw))'
                      : 'repeat(5, minmax(0, 10.2cqw))',
                  gridAutoRows: 'max-content',
                  justifyContent: 'center',
                  gap: 'clamp(6px, 0.9cqw, 14px)',
                  maxWidth: '94%',
                }}
              >
                {sortedHand.map((card) => (
                  <div key={card.instanceId} style={{ width: '100%' }}>
                    <GwentCard
                      card={getCardDef(card.definitionId)}
                      variant="deck"
                      disabled={me.mulliganDone || me.mulliganRemaining <= 0}
                      onClick={() => sendGameAction({ type: 'MULLIGAN_CARD', cardInstanceId: card.instanceId })}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div style={{ flexShrink: 0 }}>
              {!me.mulliganDone && (
                <button
                  className="btn-gwent btn-gwent-primary"
                  style={{ padding: '10px 28px', fontSize: 'clamp(12px, 1.05cqw, 16px)' }}
                  onClick={() => sendGameAction({ type: 'FINISH_MULLIGAN' })}
                >
                  Finish Redrawing &amp; Begin Battle
                </button>
              )}
            </div>
          </div>
        )}

        {/* 3. Pending Choice Modal (Medic / Emhyr / Eredin — with Agile Row Picker for Medic!) */}
        {pendingChoice && pendingChoice.type !== 'decoy_target' && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(6, 5, 4, 0.9)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 24,
              zIndex: 82,
            }}
          >
            {medicAgileCard ? (
              <div className="panel-solid" style={{ padding: '24px 30px', textAlign: 'center', maxWidth: 420 }}>
                <h2 className="font-display" style={{ color: '#f0cf7b', marginBottom: 10 }}>
                  Choose Row for {getCardDef(medicAgileCard.definitionId).name}
                </h2>
                <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', marginBottom: 18 }}>
                  This revived unit is Agile. Select which row to deploy it on:
                </p>
                <div style={{ display: 'flex', gap: 12, marginBottom: 12 }}>
                  {getCardDef(medicAgileCard.definitionId).rows.map((r) => (
                    <button
                      key={r}
                      className="btn-gwent btn-gwent-primary"
                      style={{ flex: 1 }}
                      onClick={() => {
                        sendGameAction({
                          type: 'RESOLVE_CHOICE',
                          cardInstanceId: medicAgileCard.instanceId,
                          targetRow: r,
                        });
                        setMedicAgileCard(null);
                      }}
                    >
                      {r === 'melee' ? 'Close Combat' : r === 'ranged' ? 'Ranged' : 'Siege'}
                    </button>
                  ))}
                </div>
                <button className="btn-gwent" onClick={() => setMedicAgileCard(null)}>
                  Back to Discard Pile
                </button>
              </div>
            ) : (
              <>
                <h2 className="font-display" style={{ color: '#f0cf7b', marginBottom: 16 }}>
                  {pendingChoice.prompt}
                </h2>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 150px))',
                    gridAutoRows: 'max-content',
                    justifyContent: 'center',
                    gap: 14,
                    maxWidth: '88%',
                    maxHeight: '68%',
                    overflowY: 'auto',
                    padding: 8,
                  }}
                >
                  {(pendingChoice.candidates ?? []).map((cand) => {
                    const def = getCardDef(cand.definitionId);
                    return (
                      <div key={cand.instanceId} style={{ width: '100%' }}>
                        <GwentCard
                          card={def}
                          variant="deck"
                          onClick={() => {
                            if (pendingChoice.type === 'medic_revive' && def.rows.length > 1) {
                              setMedicAgileCard(cand);
                              return;
                            }
                            sendGameAction({
                              type: 'RESOLVE_CHOICE',
                              cardInstanceId: cand.instanceId,
                              targetRow: def.rows[0],
                            });
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
                {pendingChoice.type === 'medic_revive' && (
                  <button
                    className="btn-gwent"
                    style={{ marginTop: 16 }}
                    onClick={() => sendGameAction({ type: 'RESOLVE_CHOICE', skip: true })}
                  >
                    Skip Revival
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {/* 4. Emhyr Emperor Revealed Cards (Dismissible!) */}
        {(() => {
          const revealedKey = me.revealedOpponentCards
            ? `${gameView.roundNumber}:${me.revealedOpponentCards.map((c) => c.instanceId).join(',')}`
            : null;
          if (!me.revealedOpponentCards || me.revealedOpponentCards.length === 0 || dismissedRevealedKey === revealedKey) {
            return null;
          }
          return (
            <div
              style={{
                position: 'absolute',
                bottom: '16%',
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: 55,
              }}
            >
              <div className="panel-solid" style={{ padding: '12px 16px', textAlign: 'center', borderColor: '#fde047' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, marginBottom: 8 }}>
                  <div className="font-display" style={{ fontSize: '0.78rem', color: '#f0cf7b' }}>
                    REVEALED FROM {opponent.name.toUpperCase()}&apos;S HAND
                  </div>
                  <button
                    className="btn-gwent"
                    style={{ padding: 4 }}
                    aria-label="Dismiss revealed cards"
                    onClick={() => setDismissedRevealedKey(revealedKey)}
                  >
                    <X size={13} />
                  </button>
                </div>
                <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
                  {me.revealedOpponentCards.map((c) => (
                    <div key={c.instanceId} style={{ width: 95 }}>
                      <GwentCard card={getCardDef(c.definitionId)} variant="deck" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          );
        })()}

        {/* 5. Graveyard Inspector Modal */}
        {graveyardModal && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(6, 5, 4, 0.88)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 85,
            }}
            onClick={() => setGraveyardModal(null)}
          >
            <div
              className="panel-solid"
              style={{ padding: 22, maxWidth: '82%', maxHeight: '82%', display: 'flex', flexDirection: 'column' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <h3 className="font-display" style={{ color: '#f0cf7b' }}>{graveyardModal.title}</h3>
                <button className="btn-gwent" style={{ padding: 6 }} aria-label="Close discard pile" onClick={() => setGraveyardModal(null)}>
                  <X size={15} />
                </button>
              </div>
              {graveyardModal.cards.length === 0 ? (
                <div style={{ padding: 28, color: 'var(--text-muted)', textAlign: 'center' }}>Discard pile is empty.</div>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(125px, 1fr))',
                    gridAutoRows: 'max-content',
                    gap: 12,
                    overflowY: 'auto',
                    padding: 4,
                  }}
                >
                  {graveyardModal.cards.map((c) => (
                    <div key={c.instanceId} style={{ width: '100%' }}>
                      <GwentCard card={getCardDef(c.definitionId)} variant="deck" />
                    </div>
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
              position: 'absolute',
              inset: 0,
              background: 'rgba(6, 5, 4, 0.86)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 90,
            }}
          >
            <div className="panel-solid" style={{ padding: 26, maxWidth: 380, textAlign: 'center' }}>
              <h3 className="font-display" style={{ color: '#f0cf7b', marginBottom: 8 }}>Forfeit Match?</h3>
              <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', marginBottom: 18 }}>
                You will immediately concede this match to {opponent.name}.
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

        {/* 7. Authentic Witcher 3 End Screen (end_win.png / end_lose.png / end_draw.png) */}
        {phase === 'game_over' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(8, 7, 6, 0.94)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 24,
              zIndex: 95,
            }}
          >
            <img
              src={
                gameView.winnerId === me.id
                  ? '/img/icons/end_win.png'
                  : gameView.winnerId === null
                    ? '/img/icons/end_draw.png'
                    : '/img/icons/end_lose.png'
              }
              alt="Match Result"
              style={{ height: '34%', objectFit: 'contain', marginBottom: 16 }}
            />

            {/* Round-by-Round Table */}
            <div
              style={{
                width: 'min(540px, 85%)',
                borderTop: '1px solid rgba(218, 165, 32, 0.35)',
                borderBottom: '1px solid rgba(218, 165, 32, 0.35)',
                marginBottom: 22,
              }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1.2fr repeat(3, 1fr)',
                  padding: '8px 14px',
                  fontSize: '0.8rem',
                  color: '#8e806b',
                  textAlign: 'center',
                }}
              >
                <span />
                <span>Round 1</span>
                <span>Round 2</span>
                <span>Round 3</span>
              </div>
              {[
                { label: me.name, id: me.id },
                { label: opponent.name, id: opponent.id },
              ].map((row) => (
                <div
                  key={row.id}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1.2fr repeat(3, 1fr)',
                    padding: '9px 14px',
                    alignItems: 'center',
                    textAlign: 'center',
                    borderTop: '1px solid rgba(255,255,255,0.06)',
                  }}
                >
                  <span className="font-display" style={{ textAlign: 'right', paddingRight: 16, color: '#e6a832', fontSize: '0.92rem' }}>
                    {row.label}
                  </span>
                  {[0, 1, 2].map((idx) => {
                    const r = gameView.roundHistory[idx];
                    const val = r ? (r.scores[row.id] ?? 0) : '—';
                    const won = r?.winnerId === row.id;
                    return (
                      <strong
                        key={idx}
                        style={{
                          fontSize: '1.2rem',
                          color: won ? '#f0cf7b' : '#b8b0a2',
                        }}
                      >
                        {val}
                      </strong>
                    );
                  })}
                </div>
              ))}
            </div>

            {rematchOfferedBy && (
              <div style={{ color: '#4ade80', fontSize: '0.9rem', marginBottom: 12 }}>
                {rematchOfferedBy} offered a rematch!
              </div>
            )}

            <div style={{ display: 'flex', gap: 14 }}>
              <button className="btn-gwent btn-gwent-primary" style={{ padding: '12px 26px' }} onClick={requestRematch}>
                <RotateCcw size={16} /> Play Again
              </button>
              <button className="btn-gwent" style={{ padding: '12px 26px' }} onClick={exitMatchToMenu}>
                Main Menu
              </button>
            </div>
          </motion.div>
        )}
      </div>
    </div>
  );
};

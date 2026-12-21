import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  BookOpen,
  Bot,
  Check,
  Copy,
  Layers,
  Music,
  Swords,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { FACTION_LIST, FACTIONS, LEADERS, validateDeck } from '@gwent/shared';
import type { FactionId } from '@gwent/shared';
import { useGameStore } from '../store/useGameStore';
import { soundManager } from '../audio/soundManager';
import { FactionCrest } from './FactionCrest';
import { getLeaderSmSrc } from '../assets/cardAssets';

export const MainMenu: React.FC = () => {
  const {
    connected,
    playerId,
    playerName,
    onlineCount,
    queueCount,
    activeMatches,
    activeFaction,
    decks,
    inQueue,
    incomingChallenge,
    setPlayerName,
    setScreen,
    joinQueue,
    leaveQueue,
    createLobby,
    joinLobby,
    challengePlayer,
    respondChallenge,
    startAiMatch,
    pushToast,
  } = useGameStore();

  const [nameDraft, setNameDraft] = useState(playerName);
  useEffect(() => {
    setNameDraft(playerName);
  }, [playerName]);
  const [joinCode, setJoinCode] = useState('');
  const [targetId, setTargetId] = useState('');
  const [copiedId, setCopiedId] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showAiPicker, setShowAiPicker] = useState(false);
  const [musicOn, setMusicOn] = useState(soundManager.isMusicEnabled());
  const [sfxOn, setSfxOn] = useState(soundManager.isSfxEnabled());

  const activeDeck = decks[activeFaction];
  const deckValidation = validateDeck(activeDeck);
  const factionInfo = FACTIONS[activeFaction];
  const leaderInfo = LEADERS[activeDeck.leaderId];

  const handleCopyId = () => {
    if (!playerId) return;
    void navigator.clipboard.writeText(playerId);
    setCopiedId(true);
    pushToast(`Copied Player ID ${playerId}`, 'success');
    window.setTimeout(() => setCopiedId(false), 1800);
  };

  const handleSaveName = () => {
    setPlayerName(nameDraft);
    pushToast('Player name updated.', 'success');
  };

  return (
    <div
      className="gwent-tavern-bg"
      style={{
        height: '100%',
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '20px 32px',
        overflowY: 'auto',
      }}
      onClick={() => soundManager.ensureMusicPlaying()}
    >
      {/* Top Status Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 11px',
              borderRadius: 20,
              fontSize: '0.78rem',
              background: connected ? 'rgba(22, 101, 52, 0.35)' : 'rgba(127, 29, 29, 0.45)',
              border: `1px solid ${connected ? '#4ade80' : '#f87171'}`,
              color: connected ? '#bbf7d0' : '#fecaca',
            }}
          >
            {connected ? <Wifi size={14} /> : <WifiOff size={14} />}
            {connected
              ? `Online • ${onlineCount} ${onlineCount === 1 ? 'player' : 'players'} • ${activeMatches} ${activeMatches === 1 ? 'match' : 'matches'}`
              : 'Reconnecting...'}
          </div>
          {queueCount > 0 && (
            <div style={{ fontSize: '0.78rem', color: 'var(--gold-bright)' }}>
              {queueCount} waiting in random queue
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            className="btn-gwent"
            style={{ padding: '7px 12px', fontSize: '0.75rem' }}
            onClick={() => setShowRules(true)}
          >
            <BookOpen size={15} /> Rules
          </button>
          <button
            className="btn-gwent"
            style={{ padding: '7px 10px' }}
            title={musicOn ? 'Mute Tavern Music' : 'Play Tavern Music'}
            aria-label={musicOn ? 'Mute Tavern Music' : 'Play Tavern Music'}
            onClick={() => setMusicOn(soundManager.toggleMusic())}
          >
            <Music size={15} style={{ opacity: musicOn ? 1 : 0.4 }} />
          </button>
          <button
            className="btn-gwent"
            style={{ padding: '7px 10px' }}
            title={sfxOn ? 'Mute Sound Effects' : 'Enable Sound Effects'}
            aria-label={sfxOn ? 'Mute Sound Effects' : 'Enable Sound Effects'}
            onClick={() => setSfxOn(soundManager.toggleSfx())}
          >
            {sfxOn ? <Volume2 size={15} /> : <VolumeX size={15} style={{ opacity: 0.5 }} />}
          </button>
        </div>
      </div>

      {/* Main Content Grid */}
      <div
        style={{
          maxWidth: 1120,
          width: '100%',
          margin: 'auto',
          display: 'grid',
          gridTemplateColumns: '1.1fr 0.9fr',
          gap: 28,
          alignItems: 'center',
        }}
      >
        {/* Left: Branding & Primary Play Modes */}
        <div>
          <motion.div initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }}>
            <div
              className="font-display"
              style={{
                fontSize: '0.82rem',
                letterSpacing: '0.28em',
                color: 'var(--gold-mid)',
                marginBottom: 6,
              }}
            >
              THE WITCHER 3: WILD HUNT
            </div>
            <h1
              className="font-display"
              style={{
                fontSize: '3.8rem',
                fontWeight: 800,
                letterSpacing: '0.1em',
                lineHeight: 1,
                background: 'linear-gradient(180deg, #fff1c2 0%, #d4a647 60%, #8f651d 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                filter: 'drop-shadow(0 4px 12px rgba(0,0,0,0.85))',
                marginBottom: 10,
              }}
            >
              GWENT
            </h1>
            <p className="font-lore" style={{ fontSize: '1.15rem', color: 'var(--text-muted)', marginBottom: 26 }}>
              “Care for a round of Gwent?” — Authentic Witcher 3 card art, tavern soundtracks, smooth animations, and real-time online duels.
            </p>
          </motion.div>

          {/* Active Deck Summary Bar with real Leader portrait & Faction shield */}
          <div
            className="panel-wood"
            style={{
              padding: '12px 16px',
              marginBottom: 20,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 14,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <img
                src={getLeaderSmSrc(activeDeck.leaderId)}
                alt={leaderInfo?.name}
                style={{
                  width: 44,
                  height: 62,
                  objectFit: 'cover',
                  borderRadius: 4,
                  border: '1px solid var(--gold-mid)',
                }}
              />
              <FactionCrest faction={activeFaction} size={42} />
              <div>
                <div className="font-display" style={{ fontSize: '1rem', color: 'var(--gold-bright)' }}>
                  {factionInfo.name}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  {leaderInfo?.name} — {leaderInfo?.title}
                </div>
                <div
                  style={{
                    fontSize: '0.74rem',
                    marginTop: 2,
                    color: deckValidation.valid ? '#86efac' : '#fca5a5',
                  }}
                >
                  {deckValidation.valid
                    ? `Deck Ready • ${deckValidation.unitCount} Units, ${deckValidation.specialCount} Specials`
                    : deckValidation.errors[0]}
                </div>
              </div>
            </div>
            <button
              className="btn-gwent"
              onClick={() => {
                soundManager.playSfx('menu_opening');
                setScreen('deck_builder');
              }}
            >
              <Layers size={16} /> Deck Builder
            </button>
          </div>

          {/* Play Action Buttons */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <button
              className="btn-gwent btn-gwent-primary"
              style={{ padding: '16px 20px', fontSize: '0.96rem' }}
              disabled={!connected || !deckValidation.valid || inQueue}
              onClick={joinQueue}
            >
              <Swords size={19} /> Random Party
            </button>

            <button
              className="btn-gwent"
              style={{ padding: '16px 20px', fontSize: '0.96rem' }}
              disabled={!connected || !deckValidation.valid}
              onClick={() => setShowAiPicker(true)}
            >
              <Bot size={19} /> Practice vs AI
            </button>
          </div>
        </div>

        {/* Right: Player Identity & Private 2-Player Lobby / Challenge */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="panel-wood" style={{ padding: '18px 20px' }}>
            <div
              className="font-display"
              style={{ fontSize: '0.84rem', color: 'var(--gold-mid)', letterSpacing: '0.12em', marginBottom: 12 }}
            >
              YOUR PLAYER IDENTITY
            </div>

            <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
              <input
                className="input-gwent"
                style={{ flex: 1 }}
                value={nameDraft}
                maxLength={24}
                onChange={(e) => setNameDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSaveName()}
                placeholder="Your Tavern Name"
              />
              <button className="btn-gwent" style={{ padding: '8px 14px' }} onClick={handleSaveName}>
                Save
              </button>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 14px',
                borderRadius: 4,
                background: 'rgba(10, 6, 3, 0.72)',
                border: '1px dashed rgba(212, 175, 55, 0.45)',
              }}
            >
              <div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                  Your Unique Player ID
                </div>
                <div
                  className="font-display"
                  style={{ fontSize: '1.2rem', color: 'var(--gold-bright)', letterSpacing: '0.12em' }}
                >
                  {playerId || 'Connecting...'}
                </div>
              </div>
              <button className="btn-gwent" style={{ padding: '7px 12px', fontSize: '0.76rem' }} onClick={handleCopyId}>
                {copiedId ? <Check size={14} /> : <Copy size={14} />}
                {copiedId ? 'Copied' : 'Copy ID'}
              </button>
            </div>
          </div>

          <div className="panel-wood" style={{ padding: '18px 20px' }}>
            <div
              className="font-display"
              style={{ fontSize: '0.84rem', color: 'var(--gold-mid)', letterSpacing: '0.12em', marginBottom: 12 }}
            >
              DUEL A FRIEND (2-PLAYER LOBBY)
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: 5 }}>
                Challenge Online Player by Player ID
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input-gwent"
                  style={{ flex: 1, textTransform: 'uppercase' }}
                  placeholder="e.g. GWNT-7K4M"
                  value={targetId}
                  onChange={(e) => setTargetId(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && targetId.trim() && challengePlayer(targetId)}
                />
                <button
                  className="btn-gwent btn-gwent-primary"
                  disabled={!connected || !deckValidation.valid || !targetId.trim()}
                  onClick={() => challengePlayer(targetId)}
                >
                  <UserPlus size={15} /> Challenge
                </button>
              </div>
            </div>

            <div
              style={{
                borderTop: '1px solid rgba(212,175,55,0.2)',
                paddingTop: 14,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input-gwent"
                  style={{ flex: 1, textTransform: 'uppercase' }}
                  placeholder="Enter 6-char Lobby Code"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && joinCode.trim() && joinLobby(joinCode)}
                />
                <button
                  className="btn-gwent"
                  disabled={!connected || !deckValidation.valid || !joinCode.trim()}
                  onClick={() => joinLobby(joinCode)}
                >
                  Join Code
                </button>
              </div>

              <button
                className="btn-gwent"
                style={{ width: '100%' }}
                disabled={!connected || !deckValidation.valid}
                onClick={createLobby}
              >
                <Users size={16} /> Create Private Lobby
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div style={{ textAlign: 'center', fontSize: '0.74rem', color: 'var(--text-muted)', opacity: 0.72 }}>
        GWENT-OG • Authentic Witcher 3 Art &amp; Audio • Authoritative Multiplayer Server • Zero-Trust Self-Hosted
      </div>

      {/* Searching Queue Modal */}
      <AnimatePresence>
        {inQueue && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(6, 5, 4, 0.85)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 50,
            }}
          >
            <div className="panel-solid" style={{ padding: '28px 36px', textAlign: 'center', maxWidth: 400 }}>
              <img src="/img/icons/notif_me_coin.png" alt="" style={{ height: 76, marginBottom: 10 }} />
              <h2 className="font-display" style={{ fontSize: '1.3rem', color: 'var(--gold-bright)', marginBottom: 8 }}>
                Searching for Opponent...
              </h2>
              <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', marginBottom: 20 }}>
                Waiting for another player to join the Random Party queue.
              </p>
              <button className="btn-gwent btn-gwent-danger" onClick={leaveQueue}>
                Cancel Search
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Incoming Player ID Challenge */}
      <AnimatePresence>
        {incomingChallenge && (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            style={{
              position: 'fixed',
              bottom: 84,
              right: 24,
              zIndex: 60,
              maxWidth: 360,
            }}
          >
            <div className="panel-solid" style={{ padding: '18px 20px', borderColor: '#fde047' }}>
              <div className="font-display" style={{ color: 'var(--gold-bright)', fontSize: '0.95rem', marginBottom: 6 }}>
                ⚔️ Duel Challenge Received!
              </div>
              <p style={{ fontSize: '0.86rem', color: 'var(--text-light)', marginBottom: 14 }}>
                <strong>{incomingChallenge.fromPlayerName}</strong> ({incomingChallenge.fromPlayerId}) challenges you with{' '}
                <strong>{FACTIONS[incomingChallenge.fromFaction].name}</strong>!
              </p>
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  className="btn-gwent btn-gwent-primary"
                  style={{ flex: 1 }}
                  onClick={() => respondChallenge(true)}
                >
                  Accept
                </button>
                <button
                  className="btn-gwent btn-gwent-danger"
                  style={{ flex: 1 }}
                  onClick={() => respondChallenge(false)}
                >
                  Decline
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* AI Opponent Faction Picker */}
      <AnimatePresence>
        {showAiPicker && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(6, 5, 4, 0.86)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 55,
            }}
            onClick={() => setShowAiPicker(false)}
          >
            <div
              className="panel-solid"
              style={{ padding: '24px 28px', width: 480, maxWidth: '92vw' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <h2 className="font-display" style={{ fontSize: '1.2rem', color: 'var(--gold-bright)' }}>
                  Choose AI Opponent Faction
                </h2>
                <button className="btn-gwent" style={{ padding: 6 }} aria-label="Close faction picker" onClick={() => setShowAiPicker(false)}>
                  <X size={16} />
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {FACTION_LIST.map((f) => (
                  <button
                    key={f.id}
                    className="btn-gwent"
                    style={{ justifyContent: 'flex-start', padding: '10px 14px', textTransform: 'none' }}
                    onClick={() => {
                      setShowAiPicker(false);
                      startAiMatch(f.id as FactionId);
                    }}
                  >
                    <FactionCrest faction={f.id} size={34} />
                    <div style={{ textAlign: 'left' }}>
                      <div className="font-display" style={{ fontSize: '0.92rem' }}>{f.name}</div>
                      <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', fontFamily: 'Inter, sans-serif', fontWeight: 400 }}>
                        {f.perkDescription}
                      </div>
                    </div>
                  </button>
                ))}
                <button
                  className="btn-gwent btn-gwent-primary"
                  style={{ marginTop: 6 }}
                  onClick={() => {
                    setShowAiPicker(false);
                    startAiMatch(undefined);
                  }}
                >
                  Random Opponent Faction
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Rules Modal */}
      <AnimatePresence>
        {showRules && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(6, 5, 4, 0.88)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 60,
            }}
            onClick={() => setShowRules(false)}
          >
            <div
              className="panel-solid"
              style={{ padding: '24px 28px', maxWidth: 640, maxHeight: '85vh', overflowY: 'auto' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <h2 className="font-display" style={{ color: 'var(--gold-bright)', fontSize: '1.25rem' }}>
                  How to Play Witcher 3 Gwent
                </h2>
                <button className="btn-gwent" style={{ padding: 6 }} aria-label="Close rules" onClick={() => setShowRules(false)}>
                  <X size={16} />
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: '0.88rem', lineHeight: 1.55, color: 'var(--text-light)' }}>
                <p>
                  <strong>Objective:</strong> Win <strong>2 out of 3 rounds</strong> by finishing with a higher total strength across Close Combat, Ranged, and Siege rows. You draw 10 cards at the start and do not automatically draw between rounds — knowing when to pass is key.
                </p>
                <p>
                  <strong>Key Abilities:</strong> <em>Spy</em> deploys on the enemy row and draws 2 cards • <em>Medic</em> revives a non-hero unit from your discard pile • <em>Tight Bond</em> multiplies matching units on the same row • <em>Muster</em> summons all matching allies from deck &amp; hand • <em>Scorch</em> destroys the strongest non-hero unit(s) • <em>Commander&apos;s Horn</em> doubles a row • <em>Heroes</em> are immune to weather, horns, decoys, and scorches.
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

import React, { useState } from 'react';
import { ArrowLeft, Check, Copy, Layers, Link as LinkIcon, Send, ShieldCheck } from 'lucide-react';
import { FACTIONS, LEADERS, validateDeck } from '@gwent/shared';
import { useGameStore } from '../store/useGameStore';
import { FactionCrest } from './FactionCrest';
import { getLeaderSmSrc } from '../assets/cardAssets';

export const LobbyView: React.FC = () => {
  const {
    lobby,
    playerId,
    chat,
    activeFaction,
    decks,
    setLobbyReady,
    leaveLobby,
    setScreen,
    sendChat,
    pushToast,
  } = useGameStore();
  const [chatText, setChatText] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  if (!lobby) return null;

  const mySlot = lobby.players.find((p) => p.id === playerId);
  const opponentSlot = lobby.players.find((p) => p.id !== playerId);
  const deckValidation = validateDeck(decks[activeFaction]);

  const copyCode = () => {
    void navigator.clipboard.writeText(lobby.code);
    setCopiedCode(true);
    pushToast(`Lobby code ${lobby.code} copied!`, 'success');
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const copyInviteLink = () => {
    const url = `${window.location.origin}/?join=${lobby.code}`;
    void navigator.clipboard.writeText(url);
    pushToast('Direct invite link copied to clipboard!', 'success');
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    sendChat(chatText);
    setChatText('');
  };

  return (
    <div
      className="gwent-tavern-bg"
      style={{
        height: '100%',
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        padding: '24px 32px',
        overflowY: 'auto',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <button className="btn-gwent" onClick={leaveLobby}>
          <ArrowLeft size={16} /> Leave Lobby
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              padding: '8px 16px',
              borderRadius: 4,
              background: 'rgba(10, 6, 3, 0.78)',
              border: '1px solid var(--gold-mid)',
            }}
          >
            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginRight: 8 }}>LOBBY CODE</span>
            <strong className="font-display" style={{ fontSize: '1.15rem', color: 'var(--gold-bright)', letterSpacing: '0.14em' }}>
              {lobby.code}
            </strong>
          </div>
          <button className="btn-gwent" onClick={copyCode}>
            {copiedCode ? <Check size={15} /> : <Copy size={15} />} Copy Code
          </button>
          <button className="btn-gwent btn-gwent-primary" onClick={copyInviteLink}>
            <LinkIcon size={15} /> Copy Invite Link
          </button>
        </div>
      </div>

      <div
        style={{
          maxWidth: 980,
          width: '100%',
          margin: 'auto',
          display: 'grid',
          gridTemplateColumns: '1fr 320px',
          gap: 22,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            {[mySlot, opponentSlot].map((slot, idx) => (
              <div
                key={idx}
                className="panel-wood"
                style={{
                  padding: 22,
                  textAlign: 'center',
                  borderColor: slot?.ready ? '#4ade80' : 'var(--border-brass)',
                  minHeight: 260,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                {slot ? (
                  <>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <img
                        src={getLeaderSmSrc(slot.leaderId)}
                        alt={LEADERS[slot.leaderId]?.name}
                        style={{ width: 54, height: 76, objectFit: 'cover', borderRadius: 5, border: '1px solid var(--gold-mid)' }}
                      />
                      <FactionCrest faction={slot.faction} size={56} />
                    </div>
                    <div className="font-display" style={{ fontSize: '1.15rem', color: 'var(--gold-bright)' }}>
                      {slot.name} {slot.id === playerId ? '(You)' : ''}
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{slot.id}</div>
                    <div style={{ fontSize: '0.84rem', color: 'var(--text-light)' }}>
                      {FACTIONS[slot.faction].name}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {LEADERS[slot.leaderId]?.name} — {LEADERS[slot.leaderId]?.title}
                    </div>
                    <div
                      style={{
                        marginTop: 4,
                        padding: '4px 12px',
                        borderRadius: 20,
                        fontSize: '0.76rem',
                        fontWeight: 700,
                        background: slot.ready ? 'rgba(22, 101, 52, 0.5)' : 'rgba(120, 80, 20, 0.35)',
                        color: slot.ready ? '#86efac' : '#fde68a',
                      }}
                    >
                      {slot.ready ? 'READY' : 'PREPARING DECK'}
                    </div>
                  </>
                ) : (
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                    Waiting for opponent to join...
                    <div style={{ fontSize: '0.78rem', marginTop: 6 }}>
                      Share lobby code <strong style={{ color: 'var(--gold-bright)' }}>{lobby.code}</strong> or the invite link above.
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          {!deckValidation.valid && (
            <div
              role="alert"
              style={{
                padding: '10px 14px',
                borderRadius: 4,
                background: 'rgba(127, 29, 29, 0.72)',
                border: '1px solid #f87171',
                color: '#fecaca',
                fontSize: '0.84rem',
                textAlign: 'center',
              }}
            >
              Active deck is invalid: {deckValidation.errors[0]} Edit your deck before readying up.
            </div>
          )}

          <div style={{ display: 'flex', gap: 12 }}>
            <button className="btn-gwent" style={{ flex: 1 }} onClick={() => setScreen('deck_builder')}>
              <Layers size={16} /> Edit Deck / Change Faction
            </button>
            <button
              className={`btn-gwent ${mySlot?.ready ? 'btn-gwent-danger' : 'btn-gwent-primary'}`}
              style={{ flex: 1, padding: '14px 20px' }}
              disabled={!mySlot?.ready && !deckValidation.valid}
              onClick={() => setLobbyReady(!mySlot?.ready)}
            >
              <ShieldCheck size={17} /> {mySlot?.ready ? 'Cancel Ready' : 'Ready to Duel'}
            </button>
          </div>
        </div>

        <div className="panel-wood" style={{ padding: 14, display: 'flex', flexDirection: 'column', height: 350 }}>
          <div className="font-display" style={{ fontSize: '0.82rem', color: 'var(--gold-mid)', marginBottom: 8 }}>
            TAVERN CHAT
          </div>
          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
            {chat.length === 0 && (
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                No messages yet...
              </div>
            )}
            {chat.map((m) => (
              <div key={m.id} style={{ fontSize: '0.82rem', lineHeight: 1.35 }}>
                <strong style={{ color: m.senderId === playerId ? '#fde047' : '#93c5fd' }}>{m.senderName}:</strong>{' '}
                <span>{m.text}</span>
              </div>
            ))}
          </div>
          <form onSubmit={handleSendChat} style={{ display: 'flex', gap: 6 }}>
            <input
              className="input-gwent"
              style={{ flex: 1, padding: '7px 10px', fontSize: '0.82rem' }}
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder="Say something..."
              maxLength={200}
            />
            <button type="submit" className="btn-gwent" style={{ padding: '7px 10px' }} aria-label="Send chat message">
              <Send size={14} />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

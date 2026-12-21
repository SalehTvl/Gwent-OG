import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useGameStore } from './store/useGameStore';
import { MainMenu } from './components/MainMenu';
import { DeckBuilder } from './components/DeckBuilder';
import { LobbyView } from './components/LobbyView';
import { GameBoard } from './components/GameBoard';

export const App: React.FC = () => {
  const { screen, toasts, supersededByTab, connect, dismissToast } = useGameStore();

  useEffect(() => {
    connect();
  }, [connect]);

  return (
    <div style={{ height: '100%', width: '100%', position: 'relative' }}>
      {screen === 'menu' && <MainMenu />}
      {screen === 'deck_builder' && <DeckBuilder />}
      {screen === 'lobby' && <LobbyView />}
      {screen === 'game' && <GameBoard />}

      {/* Tab Superseded Banner (prevents infinite 2-tab reconnect loop) */}
      {supersededByTab && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(6, 5, 4, 0.88)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 110,
          }}
        >
          <div className="panel-solid" style={{ padding: '26px 32px', maxWidth: 420, textAlign: 'center' }}>
            <h2 className="font-display" style={{ color: 'var(--gold-bright)', marginBottom: 10 }}>
              Session Active in Another Tab
            </h2>
            <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', marginBottom: 18 }}>
              Your player session was opened in another browser tab. Click below to take over the session here.
            </p>
            <button className="btn-gwent btn-gwent-primary" onClick={connect}>
              Reconnect Here
            </button>
          </div>
        </div>
      )}

      {/* Toast Notifications (anchored bottom-right so they never occlude header buttons) */}
      <div
        style={{
          position: 'fixed',
          bottom: 16,
          right: 16,
          display: 'flex',
          flexDirection: 'column-reverse',
          gap: 8,
          zIndex: 100,
          pointerEvents: 'none',
        }}
      >
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, x: 40 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 40 }}
              onClick={() => dismissToast(t.id)}
              style={{
                pointerEvents: 'auto',
                cursor: 'pointer',
                padding: '10px 16px',
                borderRadius: 6,
                maxWidth: 340,
                fontSize: '0.84rem',
                background:
                  t.kind === 'error'
                    ? '#4c1111'
                    : t.kind === 'success'
                      ? '#123d23'
                      : '#1c130c',
                border: `1px solid ${
                  t.kind === 'error'
                    ? '#f87171'
                    : t.kind === 'success'
                      ? '#4ade80'
                      : '#c59b43'
                }`,
                color: '#fef3c7',
                boxShadow: '0 8px 24px rgba(0,0,0,0.75)',
              }}
            >
              {t.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
};

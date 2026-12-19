import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useGameStore } from './store/useGameStore';
import { MainMenu } from './components/MainMenu';
import { DeckBuilder } from './components/DeckBuilder';
import { LobbyView } from './components/LobbyView';
import { GameBoard } from './components/GameBoard';

export const App: React.FC = () => {
  const { screen, toasts, connect, dismissToast } = useGameStore();

  useEffect(() => {
    connect();
  }, [connect]);

  return (
    <div style={{ height: '100%', width: '100%', position: 'relative' }}>
      {screen === 'menu' && <MainMenu />}
      {screen === 'deck_builder' && <DeckBuilder />}
      {screen === 'lobby' && <LobbyView />}
      {screen === 'game' && <GameBoard />}

      {/* Toast Notifications */}
      <div
        style={{
          position: 'fixed',
          top: 16,
          right: 16,
          display: 'flex',
          flexDirection: 'column',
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
                    ? 'rgba(127, 29, 29, 0.95)'
                    : t.kind === 'success'
                      ? 'rgba(20, 83, 45, 0.95)'
                      : 'rgba(36, 24, 15, 0.96)',
                border: `1px solid ${
                  t.kind === 'error'
                    ? '#f87171'
                    : t.kind === 'success'
                      ? '#4ade80'
                      : '#c59b43'
                }`,
                color: '#fef3c7',
                boxShadow: '0 8px 24px rgba(0,0,0,0.55)',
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

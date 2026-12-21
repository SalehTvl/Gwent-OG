// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CARDS, createGame, DEFAULT_DECKS, getClientGameView, LEADERS } from '@gwent/shared';
import { CARD_ART_MAP, LEADER_ART_MAP } from './assets/cardAssets';
import { sanitizeSavedDeck, useGameStore } from './store/useGameStore';
import { MainMenu } from './components/MainMenu';
import { DeckBuilder } from './components/DeckBuilder';
import { GameBoard } from './components/GameBoard';
import { LobbyView } from './components/LobbyView';

// Mock WebSocket so components can render cleanly in jsdom
class MockWebSocket {
  public static OPEN = 1;
  public static CONNECTING = 0;
  public readyState = 1;
  public send = vi.fn();
  public close = vi.fn();
}

beforeEach(() => {
  vi.stubGlobal('WebSocket', MockWebSocket);
  useGameStore.setState({
    screen: 'menu',
    connected: true,
    supersededByTab: false,
    playerId: 'GWNT-TEST',
    playerName: 'Geralt',
    onlineCount: 1,
    activeMatches: 0,
    activeFaction: 'northern_realms',
    decks: structuredClone(DEFAULT_DECKS),
    gameView: null,
    lobby: null,
    inQueue: false,
    toasts: [],
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Client Asset Integrity & Deck Sanitization', () => {
  it('maps every single card and leader in @gwent/shared catalog to official Witcher 3 art', () => {
    for (const cardId of Object.keys(CARDS)) {
      expect(CARD_ART_MAP[cardId], `Missing CARD_ART_MAP entry for ${cardId}`).toBeTruthy();
    }
    for (const leaderId of Object.keys(LEADERS)) {
      expect(LEADER_ART_MAP[leaderId], `Missing LEADER_ART_MAP entry for ${leaderId}`).toBeTruthy();
    }
  });

  it('sanitizes corrupted or legacy localStorage decks without crashing (P2-5)', () => {
    const cleaned = sanitizeSavedDeck('northern_realms', {
      faction: 'northern_realms',
      leaderId: 'nonexistent_leader',
      cardIds: ['nr_ves', 'deleted_legacy_card', 'ng_letho', 'token_chort', 123],
    });
    expect(cleaned.leaderId).toBe(DEFAULT_DECKS.northern_realms.leaderId);
    expect(cleaned.cardIds).toEqual(['nr_ves']);

    const fallback = sanitizeSavedDeck('monsters', { cardIds: ['bad_id'] });
    expect(fallback).toEqual(DEFAULT_DECKS.monsters);
  });
});

describe('MainMenu Component', () => {
  it('renders Player ID, singular/plural online count, and syncs nameDraft with playerName (P3-10, P3-12)', () => {
    render(<MainMenu />);
    expect(screen.getByText('GWNT-TEST')).toBeTruthy();
    expect(screen.getByText(/1 player • 0 matches/)).toBeTruthy();

    act(() => {
      useGameStore.setState({ playerName: 'Yennefer', onlineCount: 3, activeMatches: 2 });
    });
    expect(screen.getByDisplayValue('Yennefer')).toBeTruthy();
    expect(screen.getByText(/3 players • 2 matches/)).toBeTruthy();
  });
});

describe('DeckBuilder Component', () => {
  it('renders 3-column layout, opens Change Leader modal with close button & Escape, and shows invalid deck banner (P3-8, P3-9)', () => {
    useGameStore.setState({
      decks: {
        ...structuredClone(DEFAULT_DECKS),
        northern_realms: {
          faction: 'northern_realms',
          leaderId: 'foltest_siege_master',
          cardIds: ['nr_ves'], // < 22 units -> invalid
        },
      },
    });
    render(<DeckBuilder />);

    // Explicit validation banner appears when deck is invalid
    expect(screen.getByRole('alert').textContent).toContain('at least 22 unit cards');

    // Open Change Leader modal, confirm close button and Escape handler work
    fireEvent.click(screen.getByText(/Change Leader/));
    expect(screen.getByLabelText('Close leader selection')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByLabelText('Close leader selection')).toBeNull();
  });
});

describe('GameBoard Component', () => {
  it('handles gameView transitioning from null to populated without violating React Rules of Hooks (P3-1)', () => {
    const { rerender } = render(<GameBoard />);
    const state = createGame({
      matchId: 'ui-test',
      players: [
        { id: 'GWNT-TEST', name: 'Geralt', deck: DEFAULT_DECKS.northern_realms },
        { id: 'AI-1', name: 'Emhyr (AI)', deck: DEFAULT_DECKS.nilfgaard },
      ],
    });
    const view = getClientGameView(state, 'GWNT-TEST');
    act(() => {
      useGameStore.setState({ gameView: view, screen: 'game' });
    });
    rerender(<GameBoard />);

    expect(screen.getByText(/Choose a card to redraw/)).toBeTruthy();
    expect(screen.getByText('Finish Redrawing & Begin Battle')).toBeTruthy();
  });
});

describe('LobbyView Component', () => {
  it('disables Ready to Duel and shows warning when local deck is invalid (R2-3)', () => {
    useGameStore.setState({
      screen: 'lobby',
      lobby: {
        code: 'ABC123',
        hostId: 'GWNT-TEST',
        players: [
          {
            id: 'GWNT-TEST',
            name: 'Geralt',
            faction: 'northern_realms',
            leaderId: 'foltest_siege_master',
            ready: false,
            isHost: true,
          },
        ],
      },
      decks: {
        ...structuredClone(DEFAULT_DECKS),
        northern_realms: {
          faction: 'northern_realms',
          leaderId: 'foltest_siege_master',
          cardIds: ['nr_ves'], // invalid (< 22 units)
        },
      },
    });
    render(<LobbyView />);
    expect(screen.getByRole('alert').textContent).toContain('Active deck is invalid');
    const readyBtn = screen.getByText('Ready to Duel').closest('button');
    expect(readyBtn?.disabled).toBe(true);
  });
});

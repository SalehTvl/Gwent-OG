import { create } from 'zustand';
import { CARDS, DEFAULT_DECKS, LEADERS, validateDeck } from '@gwent/shared';
import type {
  ChatMessage,
  ClientGameView,
  ClientMessage,
  DeckConfig,
  FactionId,
  IncomingChallenge,
  LobbyState,
  PlayerAction,
  ServerMessage,
} from '@gwent/shared';
import { soundManager } from '../audio/soundManager';

export type ScreenName = 'menu' | 'deck_builder' | 'lobby' | 'game';

export interface ToastItem {
  id: string;
  kind: 'info' | 'error' | 'success';
  text: string;
}

const STORAGE_DECKS_KEY = 'gwent_og_decks_v1';
const STORAGE_FACTION_KEY = 'gwent_og_active_faction_v1';
const STORAGE_IDENTITY_KEY = 'gwent_og_identity_v1';

export function sanitizeSavedDeck(faction: FactionId, raw: unknown): DeckConfig {
  if (!raw || typeof raw !== 'object') {
    return structuredClone(DEFAULT_DECKS[faction]);
  }
  const candidate = raw as Partial<DeckConfig>;
  const leader =
    typeof candidate.leaderId === 'string' && LEADERS[candidate.leaderId]?.faction === faction
      ? candidate.leaderId
      : DEFAULT_DECKS[faction].leaderId;

  if (!Array.isArray(candidate.cardIds)) {
    return structuredClone(DEFAULT_DECKS[faction]);
  }

  const cleanIds = candidate.cardIds.filter((id): id is string => {
    if (typeof id !== 'string') return false;
    const def = CARDS[id];
    return Boolean(def && !def.isToken && (def.faction === 'neutral' || def.faction === faction));
  });

  if (cleanIds.length === 0) {
    return structuredClone(DEFAULT_DECKS[faction]);
  }

  return {
    faction,
    leaderId: leader,
    cardIds: cleanIds,
  };
}

function loadSavedDecks(): Record<FactionId, DeckConfig> {
  try {
    const raw = localStorage.getItem(STORAGE_DECKS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Record<FactionId, unknown>>;
      return {
        northern_realms: sanitizeSavedDeck('northern_realms', parsed.northern_realms),
        nilfgaard: sanitizeSavedDeck('nilfgaard', parsed.nilfgaard),
        monsters: sanitizeSavedDeck('monsters', parsed.monsters),
        scoiatael: sanitizeSavedDeck('scoiatael', parsed.scoiatael),
        skellige: sanitizeSavedDeck('skellige', parsed.skellige),
      };
    }
  } catch {
    // fallback
  }
  return structuredClone(DEFAULT_DECKS);
}

function loadIdentity(): { name: string; playerId?: string; reconnectToken?: string } {
  try {
    const raw = localStorage.getItem(STORAGE_IDENTITY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { name?: string; playerId?: string; reconnectToken?: string };
      return {
        name: parsed.name || 'Witcher',
        playerId: parsed.playerId,
        reconnectToken: parsed.reconnectToken,
      };
    }
  } catch {
    // fallback
  }
  return { name: `Witcher${Math.floor(100 + Math.random() * 900)}` };
}

function loadActiveFaction(): FactionId {
  try {
    const saved = localStorage.getItem(STORAGE_FACTION_KEY) as FactionId | null;
    if (saved && saved in DEFAULT_DECKS) return saved;
  } catch {
    // fallback
  }
  return 'northern_realms';
}

interface GameStoreState {
  screen: ScreenName;
  connected: boolean;
  supersededByTab: boolean;
  playerId: string;
  playerName: string;
  reconnectToken: string;
  onlineCount: number;
  queueCount: number;
  activeMatches: number;

  activeFaction: FactionId;
  decks: Record<FactionId, DeckConfig>;

  inQueue: boolean;
  queuePosition: number;
  lobby: LobbyState | null;
  incomingChallenge: IncomingChallenge | null;

  gameView: ClientGameView | null;
  isAiMatch: boolean;
  opponentConnected: boolean;
  rematchOfferedBy: string | null;
  chat: ChatMessage[];
  toasts: ToastItem[];

  connect: () => void;
  setScreen: (screen: ScreenName) => void;
  setPlayerName: (name: string) => void;
  setActiveFaction: (faction: FactionId) => void;
  updateDeck: (faction: FactionId, deck: DeckConfig) => void;
  resetDeck: (faction: FactionId) => void;

  joinQueue: () => void;
  leaveQueue: () => void;
  createLobby: () => void;
  joinLobby: (code: string) => void;
  challengePlayer: (targetPlayerId: string) => void;
  respondChallenge: (accept: boolean) => void;
  setLobbyReady: (ready: boolean) => void;
  leaveLobby: () => void;
  startAiMatch: (aiFaction?: FactionId) => void;

  sendGameAction: (action: PlayerAction) => void;
  sendChat: (text: string) => void;
  requestRematch: () => void;
  exitMatchToMenu: () => void;
  pushToast: (text: string, kind?: ToastItem['kind']) => void;
  dismissToast: (id: string) => void;
}

let socket: WebSocket | null = null;
let reconnectTimer: number | null = null;
let pingTimer: number | null = null;
let lastLogId: string | null = null;

function sendWs(msg: ClientMessage): void {
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(msg));
  }
}

export const useGameStore = create<GameStoreState>((set, get) => {
  const identity = loadIdentity();

  const saveIdentity = (name: string, playerId: string, reconnectToken: string) => {
    localStorage.setItem(
      STORAGE_IDENTITY_KEY,
      JSON.stringify({ name, playerId, reconnectToken }),
    );
  };

  const pushToast = (text: string, kind: ToastItem['kind'] = 'info') => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, kind, text }] }));
    window.setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 4500);
  };

  const handleServerMessage = (msg: ServerMessage) => {
    switch (msg.type) {
      case 'WELCOME':
        saveIdentity(msg.name, msg.playerId, msg.reconnectToken);
        set({
          playerId: msg.playerId,
          playerName: msg.name,
          reconnectToken: msg.reconnectToken,
          onlineCount: msg.onlineCount,
          activeMatches: msg.activeMatches,
        });
        // Check if URL has ?join=CODE invite parameter
        if (typeof window !== 'undefined') {
          const params = new URLSearchParams(window.location.search);
          const joinCode = params.get('join');
          if (joinCode && !get().lobby && !get().gameView) {
            window.history.replaceState({}, '', window.location.pathname);
            get().joinLobby(joinCode);
          }
        }
        break;

      case 'SERVER_STATS':
        set({
          onlineCount: msg.onlineCount,
          queueCount: msg.queueCount,
          activeMatches: msg.activeMatches,
        });
        break;

      case 'QUEUE_STATUS':
        set({ inQueue: msg.inQueue, queuePosition: msg.position });
        break;

      case 'LOBBY_UPDATE':
        set((s) => ({
          lobby: msg.lobby,
          screen: msg.lobby
            ? s.screen === 'deck_builder'
              ? 'deck_builder'
              : 'lobby'
            : s.screen === 'lobby'
              ? 'menu'
              : s.screen,
          chat: msg.lobby ? s.chat : [],
        }));
        break;

      case 'CHALLENGE_RECEIVED':
        set({ incomingChallenge: msg.challenge });
        soundManager.playSfx('turn_me');
        break;

      case 'CHALLENGE_DECLINED':
        pushToast(`${msg.byPlayerName} declined your duel challenge.`, 'info');
        break;

      case 'GAME_START':
        lastLogId = msg.view.log[msg.view.log.length - 1]?.id ?? null;
        soundManager.playSfx('game_start');
        set({
          screen: 'game',
          gameView: msg.view,
          isAiMatch: msg.isAiMatch,
          inQueue: false,
          lobby: null,
          incomingChallenge: null,
          opponentConnected: true,
          rematchOfferedBy: null,
          chat: [],
        });
        break;

      case 'GAME_STATE': {
        const latestLog = msg.view.log[msg.view.log.length - 1];
        if (latestLog && latestLog.id !== lastLogId) {
          lastLogId = latestLog.id;
          if (msg.view.lastSfx) {
            soundManager.playSfx(msg.view.lastSfx);
          }
        }
        set({ gameView: msg.view });
        break;
      }

      case 'OPPONENT_CONNECTION':
        set({ opponentConnected: msg.connected });
        pushToast(
          msg.connected
            ? 'Opponent reconnected!'
            : `Opponent disconnected. Waiting ${msg.graceSeconds ?? 60}s for reconnection...`,
          msg.connected ? 'success' : 'info',
        );
        break;

      case 'REMATCH_OFFERED':
        set({ rematchOfferedBy: msg.fromPlayerName });
        pushToast(`${msg.fromPlayerName} wants a rematch!`, 'info');
        break;

      case 'CHAT_MESSAGE':
        set((s) => ({ chat: [...s.chat.slice(-49), msg.message] }));
        break;

      case 'ERROR':
        pushToast(msg.message, 'error');
        break;

      case 'PONG':
        break;
    }
  };

  return {
    screen: 'menu',
    connected: false,
    supersededByTab: false,
    playerId: identity.playerId ?? '',
    playerName: identity.name,
    reconnectToken: identity.reconnectToken ?? '',
    onlineCount: 1,
    queueCount: 0,
    activeMatches: 0,

    activeFaction: loadActiveFaction(),
    decks: loadSavedDecks(),

    inQueue: false,
    queuePosition: 0,
    lobby: null,
    incomingChallenge: null,

    gameView: null,
    isAiMatch: false,
    opponentConnected: true,
    rematchOfferedBy: null,
    chat: [],
    toasts: [],

    connect: () => {
      if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
        return;
      }
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${proto}//${window.location.host}/ws`;
      const ws = new WebSocket(wsUrl);
      socket = ws;

      ws.onopen = () => {
        set({ connected: true, supersededByTab: false });
        const st = get();
        sendWs({
          type: 'HELLO',
          name: st.playerName,
          playerId: st.playerId || undefined,
          reconnectToken: st.reconnectToken || undefined,
        });
        if (pingTimer) window.clearInterval(pingTimer);
        pingTimer = window.setInterval(() => sendWs({ type: 'PING' }), 20_000);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as ServerMessage;
          handleServerMessage(msg);
        } catch {
          // ignore malformed
        }
      };

      ws.onclose = (ev) => {
        set({ connected: false });
        if (pingTimer) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        // Code 4001 = Replaced by another browser tab; do NOT auto-reconnect in a kick loop
        if (ev.code === 4001) {
          set({ supersededByTab: true });
          return;
        }
        if (reconnectTimer) window.clearTimeout(reconnectTimer);
        reconnectTimer = window.setTimeout(() => get().connect(), 2000);
      };
    },

    setScreen: (screen) => {
      set({ screen });
      if (screen === 'lobby' && get().lobby) {
        const deck = get().decks[get().activeFaction];
        if (validateDeck(deck).valid) {
          sendWs({ type: 'LOBBY_UPDATE_DECK', deck });
        }
      }
    },

    setPlayerName: (name) => {
      const trimmed = name.trim().slice(0, 24) || 'Witcher';
      set({ playerName: trimmed });
      saveIdentity(trimmed, get().playerId, get().reconnectToken);
      sendWs({ type: 'SET_NAME', name: trimmed });
    },

    setActiveFaction: (faction) => {
      localStorage.setItem(STORAGE_FACTION_KEY, faction);
      set({ activeFaction: faction });
      if (get().lobby && validateDeck(get().decks[faction]).valid) {
        sendWs({ type: 'LOBBY_UPDATE_DECK', deck: get().decks[faction] });
      }
    },

    updateDeck: (faction, deck) => {
      const nextDecks = { ...get().decks, [faction]: deck };
      localStorage.setItem(STORAGE_DECKS_KEY, JSON.stringify(nextDecks));
      set({ decks: nextDecks });
      // Only sync to lobby once deck is valid so swapping cards never spams INVALID_DECK toasts
      if (get().lobby && get().activeFaction === faction && validateDeck(deck).valid) {
        sendWs({ type: 'LOBBY_UPDATE_DECK', deck });
      }
    },

    resetDeck: (faction) => {
      const fresh = structuredClone(DEFAULT_DECKS[faction]);
      get().updateDeck(faction, fresh);
      pushToast('Deck restored to tournament starter list.', 'success');
    },

    joinQueue: () => {
      soundManager.ensureMusicPlaying();
      const deck = get().decks[get().activeFaction];
      sendWs({ type: 'JOIN_QUEUE', deck });
    },

    leaveQueue: () => {
      sendWs({ type: 'LEAVE_QUEUE' });
      set({ inQueue: false, queuePosition: 0 });
    },

    createLobby: () => {
      soundManager.ensureMusicPlaying();
      const deck = get().decks[get().activeFaction];
      sendWs({ type: 'CREATE_LOBBY', deck });
    },

    joinLobby: (code) => {
      soundManager.ensureMusicPlaying();
      const deck = get().decks[get().activeFaction];
      sendWs({ type: 'JOIN_LOBBY', code: code.trim().toUpperCase(), deck });
    },

    challengePlayer: (targetPlayerId) => {
      soundManager.ensureMusicPlaying();
      const deck = get().decks[get().activeFaction];
      sendWs({
        type: 'CHALLENGE_PLAYER',
        targetPlayerId: targetPlayerId.trim().toUpperCase(),
        deck,
      });
    },

    respondChallenge: (accept) => {
      const ch = get().incomingChallenge;
      if (!ch) return;
      const deck = get().decks[get().activeFaction];
      sendWs({
        type: 'RESPOND_CHALLENGE',
        lobbyCode: ch.lobbyCode,
        accept,
        deck: accept ? deck : undefined,
      });
      set({ incomingChallenge: null });
    },

    setLobbyReady: (ready) => sendWs({ type: 'LOBBY_READY', ready }),

    leaveLobby: () => {
      sendWs({ type: 'LEAVE_LOBBY' });
      set({ lobby: null, screen: 'menu' });
    },

    startAiMatch: (aiFaction) => {
      soundManager.ensureMusicPlaying();
      const deck = get().decks[get().activeFaction];
      sendWs({ type: 'START_AI_MATCH', deck, aiFaction });
    },

    sendGameAction: (action) => {
      sendWs({ type: 'GAME_ACTION', action });
    },

    sendChat: (text) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      sendWs({ type: 'CHAT', text: trimmed });
    },

    requestRematch: () => {
      sendWs({ type: 'REMATCH_REQUEST' });
      pushToast('Rematch requested...', 'info');
    },

    exitMatchToMenu: () => {
      const gv = get().gameView;
      if (gv && gv.phase !== 'game_over') {
        sendWs({ type: 'GAME_ACTION', action: { type: 'FORFEIT' } });
      } else if (gv && gv.phase === 'game_over') {
        sendWs({ type: 'LEAVE_MATCH' });
      }
      set({
        screen: 'menu',
        gameView: null,
        rematchOfferedBy: null,
        chat: [],
      });
    },

    pushToast,
    dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  };
});

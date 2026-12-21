import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { Server as HttpServer } from 'node:http';
import {
  applyAction,
  ClientMessageSchema,
  createGame,
  DEFAULT_DECKS,
  FACTION_LIST,
  getClientGameView,
  validateDeck,
} from '@gwent/shared';
import type {
  ClientMessage,
  DeckConfig,
  FactionId,
  GameState,
  LobbyState,
  ServerMessage,
} from '@gwent/shared';
import { chooseAiAction } from './ai.js';

const AI_PLAYER_PREFIX = 'AI-';
const RATE_LIMIT_WINDOW_MS = 5_000;
const RATE_LIMIT_MAX_MSGS = 40;
const RECONNECT_GRACE_MS = 60_000;
const HEARTBEAT_INTERVAL_MS = 25_000;

interface PlayerSession {
  id: string;
  name: string;
  reconnectToken: string;
  ws: WebSocket | null;
  connected: boolean;
  isAlive: boolean;
  lobbyCode: string | null;
  matchId: string | null;
  disconnectTimer: NodeJS.Timeout | null;
  msgTimestamps: number[];
}

interface LobbySlot {
  playerId: string;
  deck: DeckConfig;
  ready: boolean;
}

interface LobbyRoom {
  code: string;
  hostId: string;
  slots: Map<string, LobbySlot>;
  createdAt: number;
}

interface ActiveMatch {
  id: string;
  state: GameState;
  playerIds: [string, string];
  decks: Record<string, DeckConfig>;
  isAiMatch: boolean;
  aiPlayerId: string | null;
  aiTimer: NodeJS.Timeout | null;
  rematchVotes: Set<string>;
  updatedAt: number;
}

interface QueueEntry {
  playerId: string;
  deck: DeckConfig;
  joinedAt: number;
}

export interface GameServerOptions {
  aiDelayMs?: number;
  reconnectGraceMs?: number;
  heartbeatMs?: number;
}

function generatePlayerId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const bytes = crypto.randomBytes(4);
  for (let i = 0; i < 4; i++) {
    suffix += chars[bytes[i]! % chars.length];
  }
  return `GWNT-${suffix}`;
}

function generateLobbyCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    code += chars[bytes[i]! % chars.length];
  }
  return code;
}

function generateToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

export class GameServer {
  private readonly wss: WebSocketServer;
  private readonly sessions = new Map<string, PlayerSession>();
  private readonly socketToSession = new Map<WebSocket, PlayerSession>();
  private readonly lobbies = new Map<string, LobbyRoom>();
  private readonly matches = new Map<string, ActiveMatch>();
  private readonly queue: QueueEntry[] = [];
  private readonly aiDelayMs: number;
  private readonly reconnectGraceMs: number;
  private readonly heartbeatTimer: NodeJS.Timeout;

  constructor(httpServer: HttpServer, options: GameServerOptions = {}) {
    this.aiDelayMs = options.aiDelayMs ?? 650;
    this.reconnectGraceMs = options.reconnectGraceMs ?? RECONNECT_GRACE_MS;

    this.wss = new WebSocketServer({
      server: httpServer,
      path: '/ws',
      maxPayload: 64 * 1024, // 64 KB hard limit per frame
    });

    this.wss.on('connection', (ws, req) => this.handleConnection(ws, req));

    const hbMs = options.heartbeatMs ?? HEARTBEAT_INTERVAL_MS;
    this.heartbeatTimer = setInterval(() => this.runHeartbeat(), hbMs);
    this.heartbeatTimer.unref();
  }

  public getStats(): { onlineCount: number; queueCount: number; activeMatches: number } {
    let onlineCount = 0;
    for (const s of this.sessions.values()) {
      if (s.connected) onlineCount++;
    }
    return {
      onlineCount,
      queueCount: this.queue.length,
      activeMatches: this.matches.size,
    };
  }

  public close(): void {
    clearInterval(this.heartbeatTimer);
    for (const m of this.matches.values()) {
      if (m.aiTimer) clearTimeout(m.aiTimer);
    }
    for (const s of this.sessions.values()) {
      if (s.disconnectTimer) clearTimeout(s.disconnectTimer);
    }
    this.wss.close();
  }

  private send(ws: WebSocket | null, msg: ServerMessage): void {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify(msg));
  }

  private sendToPlayer(playerId: string, msg: ServerMessage): void {
    const session = this.sessions.get(playerId);
    if (session?.ws) {
      this.send(session.ws, msg);
    }
  }

  private sendError(ws: WebSocket | null, code: string, message: string): void {
    this.send(ws, { type: 'ERROR', code, message });
  }

  private broadcastStats(): void {
    const stats = this.getStats();
    const payload: ServerMessage = {
      type: 'SERVER_STATS',
      ...stats,
    };
    for (const session of this.sessions.values()) {
      if (session.connected && session.ws) {
        this.send(session.ws, payload);
      }
    }
  }

  private runHeartbeat(): void {
    for (const session of this.sessions.values()) {
      if (!session.ws) continue;
      if (!session.isAlive) {
        session.ws.terminate();
        continue;
      }
      session.isAlive = false;
      session.ws.ping();
    }
  }

  private checkRateLimit(session: PlayerSession): boolean {
    const now = Date.now();
    session.msgTimestamps = session.msgTimestamps.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
    if (session.msgTimestamps.length >= RATE_LIMIT_MAX_MSGS) {
      return false;
    }
    session.msgTimestamps.push(now);
    return true;
  }

  private handleConnection(ws: WebSocket, _req: IncomingMessage): void {
    ws.on('pong', () => {
      const session = this.socketToSession.get(ws);
      if (session) session.isAlive = true;
    });

    ws.on('message', (raw) => {
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(raw.toString('utf8'));
      } catch {
        this.sendError(ws, 'INVALID_JSON', 'Malformed JSON payload.');
        return;
      }

      const parsed = ClientMessageSchema.safeParse(parsedJson);
      if (!parsed.success) {
        this.sendError(ws, 'INVALID_MESSAGE', parsed.error.issues[0]?.message ?? 'Invalid message.');
        return;
      }

      this.handleMessage(ws, parsed.data);
    });

    ws.on('close', () => this.handleDisconnect(ws));
    ws.on('error', () => {
      // Errors are followed by close; handled cleanly there
    });
  }

  private handleMessage(ws: WebSocket, msg: ClientMessage): void {
    if (msg.type === 'PING') {
      this.send(ws, { type: 'PONG' });
      return;
    }

    if (msg.type === 'HELLO') {
      this.handleHello(ws, msg);
      return;
    }

    const session = this.socketToSession.get(ws);
    if (!session) {
      this.sendError(ws, 'NOT_AUTHENTICATED', 'Send HELLO first to establish a session.');
      return;
    }

    if (!this.checkRateLimit(session)) {
      this.sendError(ws, 'RATE_LIMITED', 'Too many requests. Please slow down.');
      return;
    }

    switch (msg.type) {
      case 'SET_NAME':
        session.name = msg.name;
        this.send(ws, {
          type: 'WELCOME',
          playerId: session.id,
          name: session.name,
          reconnectToken: session.reconnectToken,
          ...this.getStats(),
        });
        if (session.lobbyCode) {
          this.broadcastLobby(session.lobbyCode);
        }
        break;

      case 'JOIN_QUEUE':
        this.handleJoinQueue(session, msg.deck);
        break;

      case 'LEAVE_QUEUE':
        this.removeFromQueue(session.id);
        this.send(ws, { type: 'QUEUE_STATUS', inQueue: false, position: 0 });
        this.broadcastStats();
        break;

      case 'CREATE_LOBBY':
        this.handleCreateLobby(session, msg.deck);
        break;

      case 'JOIN_LOBBY':
        this.handleJoinLobby(session, msg.code.toUpperCase(), msg.deck);
        break;

      case 'CHALLENGE_PLAYER':
        this.handleChallengePlayer(session, msg.targetPlayerId.toUpperCase(), msg.deck);
        break;

      case 'RESPOND_CHALLENGE':
        this.handleRespondChallenge(session, msg.lobbyCode.toUpperCase(), msg.accept, msg.deck);
        break;

      case 'LOBBY_UPDATE_DECK':
        this.handleLobbyUpdateDeck(session, msg.deck);
        break;

      case 'LOBBY_READY':
        this.handleLobbyReady(session, msg.ready);
        break;

      case 'LEAVE_LOBBY':
        this.leaveLobby(session);
        break;

      case 'START_AI_MATCH':
        this.handleStartAiMatch(session, msg.deck, msg.aiFaction);
        break;

      case 'GAME_ACTION':
        this.handleGameAction(session, msg.action);
        break;

      case 'CHAT':
        this.handleChat(session, msg.text);
        break;

      case 'REMATCH_REQUEST':
        this.handleRematchRequest(session);
        break;

      case 'LEAVE_MATCH':
        this.cleanupFinishedMatchForPlayer(session);
        break;
    }
  }

  private handleHello(ws: WebSocket, msg: Extract<ClientMessage, { type: 'HELLO' }>): void {
    // Check if reconnecting to an existing session with valid token
    if (msg.playerId && msg.reconnectToken) {
      const existing = this.sessions.get(msg.playerId.toUpperCase());
      if (existing && existing.reconnectToken === msg.reconnectToken) {
        if (existing.disconnectTimer) {
          clearTimeout(existing.disconnectTimer);
          existing.disconnectTimer = null;
        }
        if (existing.ws && existing.ws !== ws) {
          this.socketToSession.delete(existing.ws);
          existing.ws.close(4001, 'Replaced by another tab');
        }
        existing.ws = ws;
        existing.connected = true;
        existing.isAlive = true;
        existing.name = msg.name;
        this.socketToSession.set(ws, existing);

        const stats = this.getStats();
        this.send(ws, {
          type: 'WELCOME',
          playerId: existing.id,
          name: existing.name,
          reconnectToken: existing.reconnectToken,
          onlineCount: stats.onlineCount,
          activeMatches: stats.activeMatches,
        });

        // Restore active match or lobby if present (never trap user in an already-finished match)
        if (existing.matchId) {
          const match = this.matches.get(existing.matchId);
          if (match && match.state.phase !== 'game_over') {
            this.send(ws, {
              type: 'GAME_START',
              view: getClientGameView(match.state, existing.id),
              isAiMatch: match.isAiMatch,
            });
            const oppId = match.playerIds[0] === existing.id ? match.playerIds[1] : match.playerIds[0];
            if (!match.isAiMatch) {
              this.sendToPlayer(oppId, { type: 'OPPONENT_CONNECTION', connected: true });
            }
          } else {
            this.cleanupFinishedMatchForPlayer(existing);
          }
        } else if (existing.lobbyCode) {
          this.broadcastLobby(existing.lobbyCode);
        }

        this.broadcastStats();
        return;
      }
    }

    // Create a fresh session
    let playerId = generatePlayerId();
    while (this.sessions.has(playerId)) {
      playerId = generatePlayerId();
    }

    const session: PlayerSession = {
      id: playerId,
      name: msg.name,
      reconnectToken: generateToken(),
      ws,
      connected: true,
      isAlive: true,
      lobbyCode: null,
      matchId: null,
      disconnectTimer: null,
      msgTimestamps: [],
    };

    this.sessions.set(playerId, session);
    this.socketToSession.set(ws, session);

    const stats = this.getStats();
    this.send(ws, {
      type: 'WELCOME',
      playerId: session.id,
      name: session.name,
      reconnectToken: session.reconnectToken,
      onlineCount: stats.onlineCount,
      activeMatches: stats.activeMatches,
    });
    this.broadcastStats();
  }

  private handleDisconnect(ws: WebSocket): void {
    const session = this.socketToSession.get(ws);
    if (!session) return;

    this.socketToSession.delete(ws);
    session.ws = null;
    session.connected = false;

    // Remove from matchmaking queue immediately
    this.removeFromQueue(session.id);

    // If in an active human match, notify opponent and start grace timer
    if (session.matchId) {
      const match = this.matches.get(session.matchId);
      if (match && match.state.phase !== 'game_over') {
        if (match.isAiMatch) {
          this.cleanupMatch(match.id);
        } else {
          const oppId = match.playerIds[0] === session.id ? match.playerIds[1] : match.playerIds[0];
          this.sendToPlayer(oppId, {
            type: 'OPPONENT_CONNECTION',
            connected: false,
            graceSeconds: Math.round(this.reconnectGraceMs / 1000),
          });
          session.disconnectTimer = setTimeout(() => {
            const liveMatch = session.matchId ? this.matches.get(session.matchId) : undefined;
            if (liveMatch && liveMatch.state.phase !== 'game_over' && !session.connected) {
              liveMatch.state = applyAction(liveMatch.state, session.id, { type: 'FORFEIT' });
              this.broadcastMatchState(liveMatch);
              this.cleanupMatch(liveMatch.id);
            }
            this.sessions.delete(session.id);
            this.broadcastStats();
          }, this.reconnectGraceMs);
          this.broadcastStats();
          return;
        }
      }
    }

    // Leave lobby if in one
    if (session.lobbyCode) {
      this.leaveLobby(session);
    }

    // Keep session briefly for quick refresh reconnect
    session.disconnectTimer = setTimeout(() => {
      if (!session.connected) {
        this.sessions.delete(session.id);
      }
    }, this.reconnectGraceMs);

    this.broadcastStats();
  }

  private ensureValidDeck(ws: WebSocket | null, deck: DeckConfig): boolean {
    const result = validateDeck(deck);
    if (!result.valid) {
      this.sendError(ws, 'INVALID_DECK', result.errors.join(' '));
      return false;
    }
    return true;
  }

  private removeFromQueue(playerId: string): void {
    const idx = this.queue.findIndex((q) => q.playerId === playerId);
    if (idx !== -1) {
      this.queue.splice(idx, 1);
    }
  }

  private handleJoinQueue(session: PlayerSession, deck: DeckConfig): void {
    if (!this.ensureValidDeck(session.ws, deck)) return;
    if (session.matchId) {
      this.cleanupFinishedMatchForPlayer(session);
      if (session.matchId) {
        this.sendError(session.ws, 'IN_MATCH', 'You are already in an active match.');
        return;
      }
    }
    if (session.lobbyCode) {
      this.leaveLobby(session);
    }

    this.removeFromQueue(session.id);

    // Pair immediately if someone else is waiting
    const opponentEntry = this.queue.shift();
    if (opponentEntry) {
      const oppSession = this.sessions.get(opponentEntry.playerId);
      if (oppSession && oppSession.connected) {
        this.send(oppSession.ws, { type: 'QUEUE_STATUS', inQueue: false, position: 0 });
        this.send(session.ws, { type: 'QUEUE_STATUS', inQueue: false, position: 0 });
        this.startHumanMatch(oppSession, opponentEntry.deck, session, deck);
        return;
      }
    }

    this.queue.push({ playerId: session.id, deck, joinedAt: Date.now() });
    this.send(session.ws, {
      type: 'QUEUE_STATUS',
      inQueue: true,
      position: this.queue.length,
    });
    this.broadcastStats();
  }

  private handleCreateLobby(session: PlayerSession, deck: DeckConfig): void {
    if (!this.ensureValidDeck(session.ws, deck)) return;
    this.cleanupFinishedMatchForPlayer(session);
    if (session.matchId) {
      this.sendError(session.ws, 'IN_MATCH', 'Finish or forfeit your current match first.');
      return;
    }
    this.removeFromQueue(session.id);
    if (session.lobbyCode) this.leaveLobby(session);

    let code = generateLobbyCode();
    while (this.lobbies.has(code)) {
      code = generateLobbyCode();
    }

    const room: LobbyRoom = {
      code,
      hostId: session.id,
      slots: new Map([[session.id, { playerId: session.id, deck, ready: false }]]),
      createdAt: Date.now(),
    };

    this.lobbies.set(code, room);
    session.lobbyCode = code;
    this.broadcastLobby(code);
  }

  private handleJoinLobby(session: PlayerSession, code: string, deck: DeckConfig): void {
    if (!this.ensureValidDeck(session.ws, deck)) return;
    this.cleanupFinishedMatchForPlayer(session);
    if (session.matchId) {
      this.sendError(session.ws, 'IN_MATCH', 'Finish or forfeit your current match first.');
      return;
    }

    const room = this.lobbies.get(code);
    if (!room) {
      this.sendError(session.ws, 'LOBBY_NOT_FOUND', `Lobby "${code}" does not exist.`);
      return;
    }
    if (room.slots.has(session.id)) {
      this.broadcastLobby(code);
      return;
    }
    if (room.slots.size >= 2) {
      this.sendError(session.ws, 'LOBBY_FULL', 'This lobby already has 2 players.');
      return;
    }

    this.removeFromQueue(session.id);
    if (session.lobbyCode) this.leaveLobby(session);

    room.slots.set(session.id, { playerId: session.id, deck, ready: false });
    session.lobbyCode = code;
    this.broadcastLobby(code);
  }

  private handleChallengePlayer(
    session: PlayerSession,
    targetPlayerId: string,
    deck: DeckConfig,
  ): void {
    if (!this.ensureValidDeck(session.ws, deck)) return;
    if (targetPlayerId === session.id) {
      this.sendError(session.ws, 'SELF_CHALLENGE', 'You cannot challenge yourself.');
      return;
    }

    const target = this.sessions.get(targetPlayerId);
    if (!target || !target.connected) {
      this.sendError(
        session.ws,
        'PLAYER_OFFLINE',
        `Player "${targetPlayerId}" is not online right now.`,
      );
      return;
    }
    if (target.matchId) {
      const targetMatch = this.matches.get(target.matchId);
      if (targetMatch && targetMatch.state.phase !== 'game_over') {
        this.sendError(
          session.ws,
          'PLAYER_BUSY',
          `${target.name} is currently in a match.`,
        );
        return;
      }
    }

    // Create a private lobby for the host and send a direct invite to the target
    this.handleCreateLobby(session, deck);
    if (!session.lobbyCode) return;

    this.send(target.ws, {
      type: 'CHALLENGE_RECEIVED',
      challenge: {
        lobbyCode: session.lobbyCode,
        fromPlayerId: session.id,
        fromPlayerName: session.name,
        fromFaction: deck.faction,
      },
    });
  }

  private handleRespondChallenge(
    session: PlayerSession,
    lobbyCode: string,
    accept: boolean,
    deck?: DeckConfig,
  ): void {
    const room = this.lobbies.get(lobbyCode);
    if (!room) {
      if (accept) {
        this.sendError(session.ws, 'LOBBY_NOT_FOUND', 'Challenge lobby is no longer active.');
      }
      return;
    }

    if (!accept) {
      this.sendToPlayer(room.hostId, {
        type: 'CHALLENGE_DECLINED',
        byPlayerName: session.name,
      });
      return;
    }

    const chosenDeck = deck ?? DEFAULT_DECKS.northern_realms;
    this.handleJoinLobby(session, lobbyCode, chosenDeck);
  }

  private handleLobbyUpdateDeck(session: PlayerSession, deck: DeckConfig): void {
    if (!this.ensureValidDeck(session.ws, deck)) return;
    if (!session.lobbyCode) return;
    const room = this.lobbies.get(session.lobbyCode);
    const slot = room?.slots.get(session.id);
    if (!room || !slot) return;

    slot.deck = deck;
    slot.ready = false;
    this.broadcastLobby(room.code);
  }

  private handleLobbyReady(session: PlayerSession, ready: boolean): void {
    if (!session.lobbyCode) return;
    const room = this.lobbies.get(session.lobbyCode);
    const slot = room?.slots.get(session.id);
    if (!room || !slot) return;

    slot.ready = ready;
    this.broadcastLobby(room.code);

    if (room.slots.size === 2) {
      const slots = Array.from(room.slots.values());
      if (slots.every((s) => s.ready)) {
        const s1 = this.sessions.get(slots[0]!.playerId);
        const s2 = this.sessions.get(slots[1]!.playerId);
        if (
          s1 &&
          s2 &&
          s1.connected &&
          s2.connected &&
          validateDeck(slots[0]!.deck).valid &&
          validateDeck(slots[1]!.deck).valid
        ) {
          this.lobbies.delete(room.code);
          s1.lobbyCode = null;
          s2.lobbyCode = null;
          this.send(s1.ws, { type: 'LOBBY_UPDATE', lobby: null });
          this.send(s2.ws, { type: 'LOBBY_UPDATE', lobby: null });
          this.startHumanMatch(s1, slots[0]!.deck, s2, slots[1]!.deck);
        }
      }
    }
  }

  private leaveLobby(session: PlayerSession): void {
    if (!session.lobbyCode) return;
    const code = session.lobbyCode;
    const room = this.lobbies.get(code);
    session.lobbyCode = null;
    this.send(session.ws, { type: 'LOBBY_UPDATE', lobby: null });

    if (!room) return;
    room.slots.delete(session.id);
    if (room.slots.size === 0) {
      this.lobbies.delete(code);
      return;
    }

    // Reassign host if host left
    if (room.hostId === session.id) {
      const nextHostId = room.slots.keys().next().value!;
      room.hostId = nextHostId;
    }
    // Reset ready states
    for (const s of room.slots.values()) {
      s.ready = false;
    }
    this.broadcastLobby(code);
  }

  private broadcastLobby(code: string): void {
    const room = this.lobbies.get(code);
    if (!room) return;

    const lobbyView: LobbyState = {
      code: room.code,
      hostId: room.hostId,
      players: Array.from(room.slots.values()).map((slot) => {
        const s = this.sessions.get(slot.playerId);
        return {
          id: slot.playerId,
          name: s?.name ?? 'Unknown',
          faction: slot.deck.faction,
          leaderId: slot.deck.leaderId,
          ready: slot.ready,
          isHost: slot.playerId === room.hostId,
        };
      }),
    };

    for (const slot of room.slots.values()) {
      this.sendToPlayer(slot.playerId, { type: 'LOBBY_UPDATE', lobby: lobbyView });
    }
  }

  private startHumanMatch(
    p1: PlayerSession,
    deck1: DeckConfig,
    p2: PlayerSession,
    deck2: DeckConfig,
  ): void {
    const matchId = `m_${crypto.randomBytes(6).toString('hex')}`;
    const state = createGame({
      matchId,
      players: [
        { id: p1.id, name: p1.name, deck: deck1 },
        { id: p2.id, name: p2.name, deck: deck2 },
      ],
    });

    const match: ActiveMatch = {
      id: matchId,
      state,
      playerIds: [p1.id, p2.id],
      decks: { [p1.id]: deck1, [p2.id]: deck2 },
      isAiMatch: false,
      aiPlayerId: null,
      aiTimer: null,
      rematchVotes: new Set(),
      updatedAt: Date.now(),
    };

    this.matches.set(matchId, match);
    p1.matchId = matchId;
    p2.matchId = matchId;

    this.send(p1.ws, {
      type: 'GAME_START',
      view: getClientGameView(state, p1.id),
      isAiMatch: false,
    });
    this.send(p2.ws, {
      type: 'GAME_START',
      view: getClientGameView(state, p2.id),
      isAiMatch: false,
    });
    this.broadcastStats();
  }

  private handleStartAiMatch(
    session: PlayerSession,
    deck: DeckConfig,
    preferredAiFaction?: FactionId,
  ): void {
    if (!this.ensureValidDeck(session.ws, deck)) return;
    this.cleanupFinishedMatchForPlayer(session);
    if (session.matchId) {
      this.cleanupMatch(session.matchId);
    }
    this.removeFromQueue(session.id);
    if (session.lobbyCode) this.leaveLobby(session);

    const aiFaction: FactionId =
      preferredAiFaction ??
      FACTION_LIST[Math.floor(Math.random() * FACTION_LIST.length)]!.id;
    const aiDeck = DEFAULT_DECKS[aiFaction];
    const aiId = `${AI_PLAYER_PREFIX}${crypto.randomBytes(3).toString('hex')}`;
    const aiNames: Record<FactionId, string> = {
      northern_realms: 'King Foltest (AI)',
      nilfgaard: 'Emhyr var Emreis (AI)',
      monsters: 'Eredin Bréacc Glas (AI)',
      scoiatael: 'Francesca Findabair (AI)',
      skellige: 'Crach an Craite (AI)',
    };

    const matchId = `m_${crypto.randomBytes(6).toString('hex')}`;
    const state = createGame({
      matchId,
      players: [
        { id: session.id, name: session.name, deck },
        { id: aiId, name: aiNames[aiFaction], deck: aiDeck },
      ],
    });

    const match: ActiveMatch = {
      id: matchId,
      state,
      playerIds: [session.id, aiId],
      decks: { [session.id]: deck, [aiId]: aiDeck },
      isAiMatch: true,
      aiPlayerId: aiId,
      aiTimer: null,
      rematchVotes: new Set(),
      updatedAt: Date.now(),
    };

    this.matches.set(matchId, match);
    session.matchId = matchId;

    this.send(session.ws, {
      type: 'GAME_START',
      view: getClientGameView(state, session.id),
      isAiMatch: true,
    });
    this.broadcastStats();
    this.scheduleAiTurnIfNeeded(match);
  }

  private handleGameAction(
    session: PlayerSession,
    action: Extract<ClientMessage, { type: 'GAME_ACTION' }>['action'],
  ): void {
    if (!session.matchId) {
      this.sendError(session.ws, 'NO_MATCH', 'You are not in an active match.');
      return;
    }
    const match = this.matches.get(session.matchId);
    if (!match) {
      session.matchId = null;
      this.sendError(session.ws, 'NO_MATCH', 'Match no longer exists.');
      return;
    }

    try {
      match.state = applyAction(match.state, session.id, action);
      match.updatedAt = Date.now();
    } catch (err) {
      this.sendError(
        session.ws,
        'ILLEGAL_ACTION',
        err instanceof Error ? err.message : 'Illegal move.',
      );
      return;
    }

    this.broadcastMatchState(match);
    if (match.state.phase !== 'game_over') {
      this.scheduleAiTurnIfNeeded(match);
    } else {
      this.broadcastStats();
    }
  }

  private scheduleAiTurnIfNeeded(match: ActiveMatch): void {
    if (!match.isAiMatch || !match.aiPlayerId) return;
    if (match.state.phase === 'game_over') return;

    const aiId = match.aiPlayerId;
    const state = match.state;
    const aiPlayer = state.players[aiId]!;

    const aiNeedsToAct =
      (state.phase === 'coin_flip_choice' && state.coinFlipChooserId === aiId) ||
      (state.phase === 'mulligan' && !aiPlayer.mulliganDone) ||
      (state.phase === 'playing' &&
        ((state.pendingChoice && state.pendingChoice.playerId === aiId) ||
          (!state.pendingChoice && state.activePlayerId === aiId && !aiPlayer.passed)));

    if (!aiNeedsToAct) return;

    if (match.aiTimer) clearTimeout(match.aiTimer);
    match.aiTimer = setTimeout(() => {
      match.aiTimer = null;
      if (!this.matches.has(match.id) || match.state.phase === 'game_over') return;

      try {
        const aiAction = chooseAiAction(match.state, aiId);
        match.state = applyAction(match.state, aiId, aiAction);
        match.updatedAt = Date.now();
        this.broadcastMatchState(match);
        this.scheduleAiTurnIfNeeded(match);
      } catch {
        // Fallback safe pass/finish if AI ever hits an edge case
        try {
          if (match.state.phase === 'mulligan') {
            match.state = applyAction(match.state, aiId, { type: 'FINISH_MULLIGAN' });
          } else if (match.state.pendingChoice?.playerId === aiId) {
            match.state = applyAction(match.state, aiId, { type: 'RESOLVE_CHOICE', skip: true });
          } else {
            match.state = applyAction(match.state, aiId, { type: 'PASS' });
          }
          this.broadcastMatchState(match);
          this.scheduleAiTurnIfNeeded(match);
        } catch {
          // Ignore if match ended
        }
      }
    }, this.aiDelayMs);
  }

  private broadcastMatchState(match: ActiveMatch): void {
    for (const pid of match.playerIds) {
      if (pid.startsWith(AI_PLAYER_PREFIX)) continue;
      this.sendToPlayer(pid, {
        type: 'GAME_STATE',
        view: getClientGameView(match.state, pid),
      });
    }
  }

  private handleChat(session: PlayerSession, text: string): void {
    const chatMsg = {
      id: `chat_${crypto.randomBytes(4).toString('hex')}`,
      senderId: session.id,
      senderName: session.name,
      text,
      timestamp: Date.now(),
    };

    if (session.matchId) {
      const match = this.matches.get(session.matchId);
      if (match) {
        for (const pid of match.playerIds) {
          if (!pid.startsWith(AI_PLAYER_PREFIX)) {
            this.sendToPlayer(pid, { type: 'CHAT_MESSAGE', message: chatMsg });
          }
        }
        return;
      }
    }

    if (session.lobbyCode) {
      const room = this.lobbies.get(session.lobbyCode);
      if (room) {
        for (const pid of room.slots.keys()) {
          this.sendToPlayer(pid, { type: 'CHAT_MESSAGE', message: chatMsg });
        }
      }
    }
  }

  private handleRematchRequest(session: PlayerSession): void {
    if (!session.matchId) return;
    const match = this.matches.get(session.matchId);
    if (!match || match.state.phase !== 'game_over') return;

    if (match.isAiMatch) {
      const humanDeck = match.decks[session.id]!;
      const aiDeck = match.decks[match.aiPlayerId!]!;
      this.cleanupMatch(match.id);
      this.handleStartAiMatch(session, humanDeck, aiDeck.faction);
      return;
    }

    match.rematchVotes.add(session.id);
    const [p1Id, p2Id] = match.playerIds;
    const oppId = p1Id === session.id ? p2Id : p1Id;

    if (match.rematchVotes.size === 2) {
      const s1 = this.sessions.get(p1Id);
      const s2 = this.sessions.get(p2Id);
      const d1 = match.decks[p1Id]!;
      const d2 = match.decks[p2Id]!;
      this.cleanupMatch(match.id);
      if (s1 && s2 && s1.connected && s2.connected) {
        this.startHumanMatch(s1, d1, s2, d2);
      }
    } else {
      this.sendToPlayer(oppId, {
        type: 'REMATCH_OFFERED',
        fromPlayerName: session.name,
      });
    }
  }

  private cleanupFinishedMatchForPlayer(session: PlayerSession): void {
    if (!session.matchId) return;
    const match = this.matches.get(session.matchId);
    if (!match) {
      session.matchId = null;
      return;
    }
    if (match.state.phase === 'game_over') {
      session.matchId = null;
      // If neither player references this finished match anymore, delete it
      const stillReferenced = match.playerIds.some((pid) => {
        const s = this.sessions.get(pid);
        return s?.matchId === match.id;
      });
      if (!stillReferenced) {
        this.cleanupMatch(match.id);
      }
    }
  }

  private cleanupMatch(matchId: string): void {
    const match = this.matches.get(matchId);
    if (!match) return;
    if (match.aiTimer) clearTimeout(match.aiTimer);
    for (const pid of match.playerIds) {
      const s = this.sessions.get(pid);
      if (s && s.matchId === matchId) {
        s.matchId = null;
      }
    }
    this.matches.delete(matchId);
    this.broadcastStats();
  }
}

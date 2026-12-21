import { z } from 'zod';
import type { ClientGameView, DeckConfig, FactionId } from './types.js';

export const FactionIdSchema = z.enum([
  'northern_realms',
  'nilfgaard',
  'monsters',
  'scoiatael',
  'skellige',
]);

export const CombatRowSchema = z.enum(['melee', 'ranged', 'siege']);

export const DeckConfigSchema = z.object({
  faction: FactionIdSchema,
  leaderId: z.string().min(1).max(64),
  cardIds: z.array(z.string().min(1).max(64)).min(1).max(80),
});

export const PlayerActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('CHOOSE_FIRST_PLAYER'),
    firstPlayerId: z.string().min(1).max(64),
  }),
  z.object({
    type: z.literal('MULLIGAN_CARD'),
    cardInstanceId: z.string().min(1).max(64),
  }),
  z.object({
    type: z.literal('FINISH_MULLIGAN'),
  }),
  z.object({
    type: z.literal('PLAY_CARD'),
    cardInstanceId: z.string().min(1).max(64),
    targetRow: CombatRowSchema.optional(),
    targetUnitInstanceId: z.string().min(1).max(64).optional(),
  }),
  z.object({
    type: z.literal('USE_LEADER'),
  }),
  z.object({
    type: z.literal('PASS'),
  }),
  z.object({
    type: z.literal('RESOLVE_CHOICE'),
    cardInstanceId: z.string().min(1).max(64).optional(),
    targetRow: CombatRowSchema.optional(),
    targetUnitInstanceId: z.string().min(1).max(64).optional(),
    skip: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('FORFEIT'),
  }),
]);

export const ClientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('HELLO'),
    name: z.string().trim().min(1).max(24),
    playerId: z.string().trim().min(4).max(24).optional(),
    reconnectToken: z.string().min(8).max(128).optional(),
  }),
  z.object({
    type: z.literal('SET_NAME'),
    name: z.string().trim().min(1).max(24),
  }),
  z.object({
    type: z.literal('JOIN_QUEUE'),
    deck: DeckConfigSchema,
  }),
  z.object({
    type: z.literal('LEAVE_QUEUE'),
  }),
  z.object({
    type: z.literal('CREATE_LOBBY'),
    deck: DeckConfigSchema,
  }),
  z.object({
    type: z.literal('JOIN_LOBBY'),
    code: z.string().trim().min(4).max(16),
    deck: DeckConfigSchema,
  }),
  z.object({
    type: z.literal('CHALLENGE_PLAYER'),
    targetPlayerId: z.string().trim().min(4).max(24),
    deck: DeckConfigSchema,
  }),
  z.object({
    type: z.literal('RESPOND_CHALLENGE'),
    lobbyCode: z.string().trim().min(4).max(16),
    accept: z.boolean(),
    deck: DeckConfigSchema.optional(),
  }),
  z.object({
    type: z.literal('LOBBY_UPDATE_DECK'),
    deck: DeckConfigSchema,
  }),
  z.object({
    type: z.literal('LOBBY_READY'),
    ready: z.boolean(),
  }),
  z.object({
    type: z.literal('LEAVE_LOBBY'),
  }),
  z.object({
    type: z.literal('START_AI_MATCH'),
    deck: DeckConfigSchema,
    aiFaction: FactionIdSchema.optional(),
  }),
  z.object({
    type: z.literal('GAME_ACTION'),
    action: PlayerActionSchema,
  }),
  z.object({
    type: z.literal('CHAT'),
    text: z.string().trim().min(1).max(200),
  }),
  z.object({
    type: z.literal('REMATCH_REQUEST'),
  }),
  z.object({
    type: z.literal('LEAVE_MATCH'),
  }),
  z.object({
    type: z.literal('PING'),
  }),
]);

export type ClientMessage = z.infer<typeof ClientMessageSchema>;

export interface LobbyPlayerSummary {
  id: string;
  name: string;
  faction: FactionId;
  leaderId: string;
  ready: boolean;
  isHost: boolean;
}

export interface LobbyState {
  code: string;
  hostId: string;
  players: LobbyPlayerSummary[];
}

export interface IncomingChallenge {
  lobbyCode: string;
  fromPlayerId: string;
  fromPlayerName: string;
  fromFaction: FactionId;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
}

export type ServerMessage =
  | {
      type: 'WELCOME';
      playerId: string;
      name: string;
      reconnectToken: string;
      onlineCount: number;
      activeMatches: number;
    }
  | {
      type: 'SERVER_STATS';
      onlineCount: number;
      queueCount: number;
      activeMatches: number;
    }
  | {
      type: 'QUEUE_STATUS';
      inQueue: boolean;
      position: number;
      deck?: DeckConfig;
    }
  | {
      type: 'LOBBY_UPDATE';
      lobby: LobbyState | null;
    }
  | {
      type: 'CHALLENGE_RECEIVED';
      challenge: IncomingChallenge;
    }
  | {
      type: 'CHALLENGE_DECLINED';
      byPlayerName: string;
    }
  | {
      type: 'GAME_START';
      view: ClientGameView;
      isAiMatch: boolean;
    }
  | {
      type: 'GAME_STATE';
      view: ClientGameView;
    }
  | {
      type: 'OPPONENT_CONNECTION';
      connected: boolean;
      graceSeconds?: number;
    }
  | {
      type: 'REMATCH_OFFERED';
      fromPlayerName: string;
    }
  | {
      type: 'CHAT_MESSAGE';
      message: ChatMessage;
    }
  | {
      type: 'ERROR';
      code: string;
      message: string;
    }
  | {
      type: 'PONG';
    };

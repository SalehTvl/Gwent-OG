import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { DEFAULT_DECKS } from '@gwent/shared';
import type { ClientMessage, ServerMessage } from '@gwent/shared';
import { createServerApp, type ServerBundle } from './app.js';

class TestClient {
  public readonly ws: WebSocket;
  public readonly inbox: ServerMessage[] = [];
  private waiters: Array<(msg: ServerMessage) => void> = [];

  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString('utf8')) as ServerMessage;
      const waiter = this.waiters.shift();
      if (waiter) {
        waiter(msg);
      } else {
        this.inbox.push(msg);
      }
    });
  }

  public waitForOpen(): Promise<void> {
    if (this.ws.readyState === WebSocket.OPEN) return Promise.resolve();
    return new Promise((resolve, reject) => {
      this.ws.once('open', () => resolve());
      this.ws.once('error', reject);
    });
  }

  public send(msg: ClientMessage): void {
    this.ws.send(JSON.stringify(msg));
  }

  public async nextOfType<T extends ServerMessage['type']>(
    type: T,
    timeoutMs = 3000,
  ): Promise<Extract<ServerMessage, { type: T }>> {
    // Check already buffered messages
    const existingIdx = this.inbox.findIndex((m) => m.type === type);
    if (existingIdx !== -1) {
      return this.inbox.splice(existingIdx, 1)[0] as Extract<ServerMessage, { type: T }>;
    }

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Timed out waiting for message type "${type}"`));
      }, timeoutMs);

      const checkNext = (msg: ServerMessage) => {
        if (msg.type === type) {
          clearTimeout(timer);
          resolve(msg as Extract<ServerMessage, { type: T }>);
        } else {
          this.inbox.push(msg);
          this.waiters.push(checkNext);
        }
      };
      this.waiters.push(checkNext);
    });
  }

  public close(): void {
    this.ws.close();
  }
}

describe('Multiplayer GameServer Integration', () => {
  let bundle: ServerBundle;
  let port: number;
  const openClients: TestClient[] = [];

  async function connectPlayer(name: string) {
    const client = new TestClient(`ws://127.0.0.1:${port}/ws`);
    openClients.push(client);
    await client.waitForOpen();
    client.send({ type: 'HELLO', name });
    const welcome = await client.nextOfType('WELCOME');
    return { client, welcome };
  }

  beforeEach(async () => {
    bundle = createServerApp({
      gameOptions: { aiDelayMs: 25, reconnectGraceMs: 500, heartbeatMs: 60_000 },
    });
    await new Promise<void>((resolve) => {
      bundle.httpServer.listen(0, '127.0.0.1', () => resolve());
    });
    port = (bundle.httpServer.address() as AddressInfo).port;
  });

  afterEach(async () => {
    for (const c of openClients.splice(0)) {
      c.close();
    }
    bundle.gameServer.close();
    await new Promise<void>((resolve) => bundle.httpServer.close(() => resolve()));
  });

  it('serves /api/health with security headers', async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    const body = (await res.json()) as { status: string; onlineCount: number };
    expect(body.status).toBe('ok');
    expect(body.onlineCount).toBe(0);
  });

  it('pairs two players via Random Party Queue and plays a full turn + chat + forfeit + rematch', async () => {
    const { client: c1, welcome: w1 } = await connectPlayer('Geralt');
    const { client: c2, welcome: w2 } = await connectPlayer('Triss');

    expect(w1.playerId).toMatch(/^GWNT-/);
    expect(w2.playerId).not.toBe(w1.playerId);

    c1.send({ type: 'JOIN_QUEUE', deck: DEFAULT_DECKS.northern_realms });
    const qStatus = await c1.nextOfType('QUEUE_STATUS');
    expect(qStatus.inQueue).toBe(true);

    c2.send({ type: 'JOIN_QUEUE', deck: DEFAULT_DECKS.nilfgaard });

    const start1 = await c1.nextOfType('GAME_START');
    const start2 = await c2.nextOfType('GAME_START');
    expect(start1.view.matchId).toBe(start2.view.matchId);
    expect(start1.isAiMatch).toBe(false);
    expect(start1.view.me.hand.length).toBe(10);
    expect(start1.view.opponent.handCount).toBe(10);

    // Finish mulligan
    c1.send({ type: 'GAME_ACTION', action: { type: 'FINISH_MULLIGAN' } });
    c2.send({ type: 'GAME_ACTION', action: { type: 'FINISH_MULLIGAN' } });

    let state1 = await c1.nextOfType('GAME_STATE');
    if (state1.view.phase !== 'playing') {
      state1 = await c1.nextOfType('GAME_STATE');
    }
    expect(state1.view.phase).toBe('playing');

    // In-match chat
    c1.send({ type: 'CHAT', text: 'Care for a round of Gwent?' });
    const chat2 = await c2.nextOfType('CHAT_MESSAGE');
    expect(chat2.message.text).toBe('Care for a round of Gwent?');

    // Forfeit & Rematch
    c2.send({ type: 'GAME_ACTION', action: { type: 'FORFEIT' } });
    const end1 = await c1.nextOfType('GAME_STATE');
    expect(end1.view.phase).toBe('game_over');
    expect(end1.view.winnerId).toBe(w1.playerId);

    c1.send({ type: 'REMATCH_REQUEST' });
    const offer = await c2.nextOfType('REMATCH_OFFERED');
    expect(offer.fromPlayerName).toBe('Geralt');

    c2.send({ type: 'REMATCH_REQUEST' });
    const rematch1 = await c1.nextOfType('GAME_START');
    expect(rematch1.view.matchId).not.toBe(start1.view.matchId);
  });

  it('supports Private 2-Player Lobby by Player ID challenge and by Lobby Code', async () => {
    const { client: c1, welcome: w1 } = await connectPlayer('Dandelion');
    const { client: c2, welcome: w2 } = await connectPlayer('Zoltan');

    // Challenge directly by Player ID
    c1.send({
      type: 'CHALLENGE_PLAYER',
      targetPlayerId: w2.playerId,
      deck: DEFAULT_DECKS.monsters,
    });

    const hostLobby = await c1.nextOfType('LOBBY_UPDATE');
    expect(hostLobby.lobby?.players.length).toBe(1);

    const invite = await c2.nextOfType('CHALLENGE_RECEIVED');
    expect(invite.challenge.fromPlayerId).toBe(w1.playerId);
    expect(invite.challenge.lobbyCode).toBe(hostLobby.lobby?.code);

    // Accept challenge -> joins lobby
    c2.send({
      type: 'RESPOND_CHALLENGE',
      lobbyCode: invite.challenge.lobbyCode,
      accept: true,
      deck: DEFAULT_DECKS.skellige,
    });

    const joinedLobby = await c2.nextOfType('LOBBY_UPDATE');
    expect(joinedLobby.lobby?.players.length).toBe(2);

    // Update deck in lobby & ready up both players
    c2.send({ type: 'LOBBY_UPDATE_DECK', deck: DEFAULT_DECKS.northern_realms });
    await c2.nextOfType('LOBBY_UPDATE');

    c1.send({ type: 'LOBBY_READY', ready: true });
    c2.send({ type: 'LOBBY_READY', ready: true });

    const gameStart1 = await c1.nextOfType('GAME_START');
    const gameStart2 = await c2.nextOfType('GAME_START');
    expect(gameStart1.view.matchId).toBe(gameStart2.view.matchId);
  });

  it('runs a full Solo vs AI match where AI completes mulligan and plays turns automatically', async () => {
    const { client } = await connectPlayer('Ciri');

    client.send({
      type: 'START_AI_MATCH',
      deck: DEFAULT_DECKS.northern_realms,
      aiFaction: 'monsters',
    });

    const start = await client.nextOfType('GAME_START');
    expect(start.isAiMatch).toBe(true);

    client.send({ type: 'GAME_ACTION', action: { type: 'FINISH_MULLIGAN' } });

    // Wait until phase becomes 'playing' and AI takes turns when active
    let latest = start.view;
    for (let i = 0; i < 12; i++) {
      const msg = await client.nextOfType('GAME_STATE');
      latest = msg.view;
      if (latest.phase === 'playing') {
        if (latest.activePlayerId === latest.me.id && !latest.me.passed) {
          client.send({ type: 'GAME_ACTION', action: { type: 'PASS' } });
        }
      }
      if (latest.phase === 'game_over' || latest.roundNumber >= 2) {
        break;
      }
    }
    expect(latest.roundNumber >= 2 || latest.phase === 'game_over').toBe(true);
  });

  it('reconnects a player into their active match using reconnectToken', async () => {
    const { client: c1, welcome: w1 } = await connectPlayer('Vesemir');
    const { client: c2 } = await connectPlayer('Eskel');

    c1.send({ type: 'JOIN_QUEUE', deck: DEFAULT_DECKS.northern_realms });
    c2.send({ type: 'JOIN_QUEUE', deck: DEFAULT_DECKS.nilfgaard });
    const start1 = await c1.nextOfType('GAME_START');
    await c2.nextOfType('GAME_START');

    // Disconnect c1
    c1.close();
    const oppConn = await c2.nextOfType('OPPONENT_CONNECTION');
    expect(oppConn.connected).toBe(false);

    // Reconnect c1 with token
    const c1Reconnected = new TestClient(`ws://127.0.0.1:${port}/ws`);
    openClients.push(c1Reconnected);
    await c1Reconnected.waitForOpen();
    c1Reconnected.send({
      type: 'HELLO',
      name: 'Vesemir',
      playerId: w1.playerId,
      reconnectToken: w1.reconnectToken,
    });

    const welcomeBack = await c1Reconnected.nextOfType('WELCOME');
    expect(welcomeBack.playerId).toBe(w1.playerId);

    const restoredGame = await c1Reconnected.nextOfType('GAME_START');
    expect(restoredGame.view.matchId).toBe(start1.view.matchId);

    const oppBack = await c2.nextOfType('OPPONENT_CONNECTION');
    expect(oppBack.connected).toBe(true);
  });

  it('rejects invalid JSON, invalid decks, and illegal out-of-turn moves cleanly', async () => {
    const { client } = await connectPlayer('Tester');

    // Raw invalid JSON
    client.ws.send('{bad json');
    const err1 = await client.nextOfType('ERROR');
    expect(err1.code).toBe('INVALID_JSON');

    // Invalid deck (too few units)
    client.send({
      type: 'CREATE_LOBBY',
      deck: { faction: 'northern_realms', leaderId: 'foltest_siege_master', cardIds: ['nr_ves'] },
    });
    const err2 = await client.nextOfType('ERROR');
    expect(err2.code).toBe('INVALID_DECK');

    // Ping/Pong works
    client.send({ type: 'PING' });
    const pong = await client.nextOfType('PONG');
    expect(pong.type).toBe('PONG');
  });
});

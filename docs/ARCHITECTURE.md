# Architecture Overview

GWENT-OG is organized as a strict TypeScript **pnpm workspace monorepo** with three decoupled packages:

```text
Gwent-OG/
├── packages/
│   ├── shared/   # Pure domain models, 100+ card catalog, deterministic Gwent engine, Zod WS protocol
│   ├── server/   # Authoritative Node.js Express + ws multiplayer server, matchmaking, lobbies, AI
│   └── client/   # React 19 + Vite + Framer Motion + Zustand SPA + Witcher 3 audio assets
├── scripts/
│   └── expose.sh # One-command zero-trust Cloudflare Tunnel launcher
└── docs/
    ├── ARCHITECTURE.md
    └── SELF_HOSTING.md
```

## Design Principles

1. **Authoritative Pure Game Engine (`packages/shared/src/engine.ts`)**
   - Every state transition is a pure function: `applyAction(state, playerId, action, rng) => nextState`.
   - Deterministic RNG injection allows 100% reproducible unit tests for random mechanics (shuffling, Monsters perk, Skellige Round 3 revival, Emhyr hand reveal).
   - `getClientGameView(state, viewerId)` strips opponent hand and deck arrays before any packet leaves the server, eliminating client-side state peeking.

2. **Scalable Lightweight Multiplayer Server (`packages/server/src/GameServer.ts`)**
   - Uses raw `ws` WebSockets on `/ws` attached to the same HTTP server that serves the built SPA, meaning only **one port** is needed.
   - All active matches, queues, and lobbies live in memory with automatic cleanup and heartbeat ping/pong (`25s`), easily supporting **50–200+ concurrent players** on a standard laptop with minimal CPU and <100 MB RAM.
   - **Player Identity**: Each player receives a human-readable `GWNT-XXXX` Player ID and a 48-char cryptographic `reconnectToken`. Refreshing a browser tab or briefly losing Wi-Fi automatically restores the player into their live match within the 60-second grace window.

3. **Security Hardening**
   - **Input Validation**: Every incoming WebSocket frame is validated against `ClientMessageSchema` (Zod) with a hard `64 KB` payload cap.
   - **Rate Limiting**: Per-socket sliding-window limiter (40 messages / 5s) + Express `express-rate-limit` on HTTP endpoints.
   - **HTTP Headers**: `helmet` enforces strict Content Security Policy (CSP), `X-Content-Type-Options: nosniff`, and `frame-ancestors: 'none'`.
   - **Deck Integrity**: Server validates every submitted deck (`>= 22` units, `<= 10` specials, faction & max-copy rules) before matchmaking or lobby creation.

4. **Frontend Architecture (`packages/client`)**
   - **Zustand Store (`useGameStore.ts`)**: Single source of truth for WebSocket connection, local deck persistence (`localStorage`), lobby/queue state, and server-authoritative `ClientGameView`.
   - **Framer Motion**: Hardware-accelerated card entrances, hover lifts, selection states, and modal transitions.
   - **Sound Manager (`soundManager.ts`)**: Contextual playback of authentic Witcher 3 sound effects triggered by server log events, plus looping tavern background music.

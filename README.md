# GWENT-OG — The Witcher 3: Wild Hunt Card Game

A clean, production-ready web recreation of the original **Gwent** mini-game from *The Witcher 3: Wild Hunt*, architected as a TypeScript monorepo with an authoritative multiplayer server, authentic rules engine, smooth animations, original tavern audio, and zero-trust self-hosting from your laptop.

## Features

- **Authentic Witcher 3 Gwent Rules Engine (`@gwent/shared`)**
  - **All 5 Factions & Perks**: Northern Realms (draw on round win), Nilfgaardian Empire (win draws), Monsters (keep 1 random non-hero unit between rounds), Scoia'tael (choose who goes first), and Skellige (revive 2 random graveyard units in Round 3).
  - **17 Playable Leaders** (both active and passive, including *Emhyr: The White Flame*, *King Bran*, *Francesca: Daisy of the Valley*, *Foltest: The Siegemaster*, *Crach an Craite*, etc.).
  - **All Card Mechanics**: Spy, Medic (with ability chaining), Tight Bond, Morale Boost, Muster (pulls from deck and hand), Scorch (Board & Row), Commander's Horn, Decoy, Agile, Hero immunity, Weather (Frost, Fog, Rain, Skellige Storm, Clear Weather), Mardroeme & Berserker transformations, and Avenger triggers (Cow → Chort, Kambi → Hemdall).
  - **Pre-Game Mulligan**: Redraw up to 2 cards before Round 1 begins.
- **Online Multiplayer (`@gwent/server`)**
  - **Random Party Matchmaking**: Queue up and get paired automatically with another online player.
  - **Private 2-Player Lobby**: Create a lobby and share its 6-character code or direct invite URL (`/?join=CODE`), or **Challenge by Player ID** (e.g., `GWNT-7K4M`) directly from the main menu!
  - **Practice vs AI**: Heuristic Gwent AI for instant solo play or deck testing.
  - **Reconnection & Anti-Cheat**: 60-second reconnection grace window with token restoration, strict Zod schema validation, and sanitized client views (opponent's hand and deck are never sent over the wire).
- **Rich Witcher 3 UI, Animations & Audio (`@gwent/client`)**
  - Authentic weathered-wood tabletop, parchment cards, hero golden sunburst frames, animated weather overlays (Frost, Fog, Rain), hover card inspector, 3-column Deck Builder, and original Witcher 3 soundtracks & sound effects.
- **Safe Laptop Self-Hosting**
  - Server binds strictly to `127.0.0.1` and exposes via **Cloudflare Tunnel (`cloudflared`)** — zero open firewall ports, zero router port forwarding, automatic HTTPS + WSS, and Cloudflare DDoS protection.

## Quick Start

### 1. Local Play (Your Browser)

```bash
pnpm install
pnpm build
pnpm start
```

Open **http://127.0.0.1:3000** in your browser (open two tabs to test 2-player online play locally!).

### 2. Host Online Safely from Your Laptop (Public HTTPS Link)

`cloudflared` is already installed on this machine. Run a single command:

```bash
pnpm expose
```

This builds the app (if needed), starts the server bound strictly to `127.0.0.1:3000`, and prints a public `https://<random>.trycloudflare.com` URL that you can share with friends anywhere in the world. Press `Ctrl+C` when done to shut everything down cleanly.

### 3. Development Mode (Hot Reload)

```bash
pnpm dev
```

- Vite frontend: `http://localhost:5173` (proxies `/api` and `/ws` to `:3000`)
- Express + WS server: `http://127.0.0.1:3000`

### 4. Run Tests & Coverage

```bash
pnpm test
pnpm test:coverage
```

## Documentation

- [Architecture Overview](./docs/ARCHITECTURE.md)
- [Safe Self-Hosting & Security Guide](./docs/SELF_HOSTING.md)

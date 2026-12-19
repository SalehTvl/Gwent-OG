# Safe Laptop Self-Hosting Guide

This guide explains how to expose your laptop-hosted GWENT-OG server to friends on the internet **without opening ports on your router, without exposing your home IP address, and without risking your local network**.

## Why Cloudflare Tunnel (`cloudflared`)?

Traditional port forwarding exposes your home IP and opens an inbound port on your router. Instead, GWENT-OG uses **Cloudflare Tunnel**:

- The Node.js server binds strictly to **`127.0.0.1:3000`** (loopback only — unreachable from your LAN or WAN).
- `cloudflared` makes an **outbound-only** encrypted QUIC/TLS connection to Cloudflare's edge network.
- Friends connect to an **HTTPS + WSS** URL (`https://....trycloudflare.com` or your own custom domain).
- Cloudflare automatically terminates TLS, hides your home IP, and mitigates volumetric DDoS attacks.

## Option A: Instant Zero-Config Hosting (Recommended for Quick Sessions)

No Cloudflare account is required. Run:

```bash
pnpm expose
```

`scripts/expose.sh` will:
1. Build the client and server if needed.
2. Start the server bound to `127.0.0.1:3000`.
3. Launch a Cloudflare Quick Tunnel and print a public URL like:
   ```text
   https://witcher-tavern-example.trycloudflare.com
   ```
4. Share that link with friends! They can click it in any desktop/laptop browser and either:
   - Click **Random Party** to match automatically, or
   - Copy their **Player ID** (`GWNT-XXXX`) and challenge each other directly, or
   - Use a **Private Lobby** invite link (`https://<tunnel-url>/?join=CODE`).

Press `Ctrl+C` when finished — both the tunnel and the local server shut down immediately.

## Option B: Permanent Custom Domain (Named Cloudflare Tunnel)

If you own a domain on Cloudflare and want a permanent URL (e.g., `https://gwent.yourdomain.com`):

1. Create a Named Tunnel in the [Cloudflare Zero Trust Dashboard](https://one.dash.cloudflare.com/) → **Networks → Tunnels**, pointing your hostname to `http://127.0.0.1:3000`.
2. Copy the tunnel token and run:
   ```bash
   CLOUDFLARE_TUNNEL_TOKEN="your-token-here" pnpm expose
   ```

## Security Checklist Built Into GWENT-OG

- [x] Loopback-only binding (`HOST=127.0.0.1`) by default
- [x] Strict Helmet CSP & security headers
- [x] WebSocket frame size cap (`64 KB`) & Zod schema validation on every message
- [x] Per-socket & HTTP rate limiting
- [x] Authoritative server state (no hidden hand/deck leakage)
- [x] Graceful shutdown & automatic idle cleanup

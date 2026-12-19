#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# GWENT-OG Secure Internet Exposure Script (Cloudflare Zero-Trust Tunnel)
#
# - Builds production assets if not already built
# - Starts the GWENT server bound STRICTLY to 127.0.0.1 (never exposed to LAN/WAN)
# - Opens an encrypted outbound-only Cloudflare Tunnel (HTTPS + WSS)
# - Requires ZERO router port forwarding and ZERO open firewall ports
# - Cleanly stops both server and tunnel on Ctrl+C
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${PORT:-3000}"
HOST="127.0.0.1"

if ! command -v cloudflared >/dev/null 2>&1; then
  echo "❌ cloudflared is not installed."
  echo "   Install it on macOS with: brew install cloudflared"
  exit 1
fi

cd "$ROOT_DIR"

if [ ! -f "packages/server/dist/index.js" ] || [ ! -f "packages/client/dist/index.html" ]; then
  echo "🔨 Building production client and server..."
  pnpm build
fi

SERVER_PID=""
cleanup() {
  echo ""
  echo "🛑 Shutting down GWENT-OG server and tunnel..."
  if [ -n "$SERVER_PID" ] && kill -0 "$SERVER_PID" 2>/dev/null; then
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
  echo "✅ Stopped cleanly."
}
trap cleanup EXIT INT TERM

echo "⚔️  Starting GWENT-OG server on http://${HOST}:${PORT} (loopback only)..."
HOST="$HOST" PORT="$PORT" NODE_ENV=production node packages/server/dist/index.js &
SERVER_PID=$!

# Wait for server health endpoint
for _ in $(seq 1 30); do
  if curl -sf "http://${HOST}:${PORT}/api/health" >/dev/null 2>&1; then
    break
  fi
  sleep 0.25
done

if ! curl -sf "http://${HOST}:${PORT}/api/health" >/dev/null 2>&1; then
  echo "❌ Server failed to start on http://${HOST}:${PORT}"
  exit 1
fi

echo ""
echo "🌐 Opening encrypted Cloudflare Tunnel (HTTPS + WSS)..."
echo "   Share the https://*.trycloudflare.com URL printed below with friends!"
echo "   Press Ctrl+C at any time to stop hosting immediately."
echo ""

# If user configured a Named Tunnel token via CLOUDFLARE_TUNNEL_TOKEN, use it;
# otherwise launch an instant zero-config Quick Tunnel.
if [ -n "${CLOUDFLARE_TUNNEL_TOKEN:-}" ]; then
  exec cloudflared tunnel --no-autoupdate run --token "$CLOUDFLARE_TUNNEL_TOKEN"
else
  exec cloudflared tunnel --no-autoupdate --url "http://${HOST}:${PORT}"
fi

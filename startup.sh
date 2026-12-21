#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$(realpath "$0")")"
if ! command -v node >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) === 22 ? 0 : 1)'; then
  echo "TigerCraft requires Node.js 22. Create a fresh Codespace using .devcontainer/devcontainer.json." >&2
  exit 1
fi
case "${1:-}" in
  "") exec bash tigercraft/lab.sh ;;
  --diagnostic) echo "TigerCraft milestone 1: browser hosting and WebSocket diagnostic only."
      echo "Open port 8080 in Codespaces. No Minecraft game, credentials or relay are exposed."
      exec node tigercraft/host.mjs ;;
  --save|--load) exec bash tigercraft/progress.sh "$@" ;;
  --lab) exec bash tigercraft/lab.sh "${2:-}" ;;
  --pin-plugin) shift; exec node tigercraft/pin.mjs "$@" ;;
  --verify-plugins) exec node tigercraft/paper.mjs --verify ;;
  --list-plugins) exec node tigercraft/paper.mjs --list ;;
  --bridge-smoke) exec node tigercraft/bridge-smoke.mjs ;;
  --status) exec node tigercraft/status.mjs ;;
  --check-client) exec bash tigercraft/check-client.sh ;;
  --build-client) exec bash tigercraft/build-client.sh ;;
  --preview) exec bash tigercraft/start-preview.sh ;;
  --preview-smoke) exec node tigercraft/preview-smoke.mjs ;;
  --audit-assets) exec node tigercraft/audit-assets.mjs ;;
  --test) exec node --test tigercraft/tools.test.mjs tigercraft/graphics.test.mjs tigercraft/controls.test.mjs tigercraft/progress.test.mjs tigercraft/paper.test.mjs tigercraft/host.test.mjs tigercraft/multiplayer.test.mjs tigercraft/preview.test.mjs tigercraft/skin-art.test.mjs tigercraft/swamp.test.mjs tigercraft/winter.test.mjs ;;
  *) echo "Usage: bash startup.sh [--save SESSION FILE.tcsave|--load NEW_SESSION FILE.tcsave|--diagnostic|--lab [id]|--pin-plugin id commit [dist/file.jar]|--verify-plugins|--list-plugins|--bridge-smoke|--status|--check-client|--build-client|--preview|--preview-smoke|--audit-assets|--test]" >&2; exit 2 ;;
esac

#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
mkdir -p .tigercraft
exec 9>.tigercraft/lab.lock
flock -n 9 || { echo 'Type stop in Paper and wait for the lab to exit first.' >&2; exit 1; }
if [[ ! -d node_modules/prismarine-nbt || ! -d node_modules/yaml ]]; then
  bash tigercraft/check-client.sh
fi
exec node tigercraft/progress.mjs "$@"

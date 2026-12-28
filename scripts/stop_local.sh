#!/usr/bin/env bash
set -euo pipefail

DATA_DIR="$HOME/.local/share/scopeguard"
PGDATA="$DATA_DIR/pgdata"
PG_BIN="/usr/lib/postgresql/16/bin"

for name in frontend backend ollama; do
  if [ "$name" = "ollama" ] && [ "${1:-}" != "--all" ]; then
    continue
  fi
  pidfile="$DATA_DIR/$name.pid"
  if [ -f "$pidfile" ]; then
    pid="$(cat "$pidfile")"
    if kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
    fi
    rm -f "$pidfile"
  fi
done

if [ "${1:-}" = "--all" ] && command -v systemctl >/dev/null 2>&1; then
  systemctl --user stop ollama.service >/dev/null 2>&1 || true
fi

if [ -f "$PGDATA/PG_VERSION" ] && "$PG_BIN/pg_ctl" -D "$PGDATA" status >/dev/null 2>&1; then
  "$PG_BIN/pg_ctl" -D "$PGDATA" stop >/dev/null
fi

echo "ScopeGuard durduruldu."

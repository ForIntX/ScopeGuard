#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DATA_DIR="$HOME/.local/share/scopeguard"
PGDATA="$DATA_DIR/pgdata"
PG_BIN="/usr/lib/postgresql/16/bin"
NODE_BIN="$ROOT/.tools/node_modules/.bin"
export PATH="$HOME/.local/bin:$NODE_BIN:$PATH"

mkdir -p "$DATA_DIR"

# 1. Local LLM (Ollama)
if command -v systemctl >/dev/null 2>&1 && systemctl --user list-unit-files ollama.service >/dev/null 2>&1; then
  systemctl --user start ollama.service >/dev/null 2>&1 || true
fi
if ! curl -fsS http://127.0.0.1:11434/api/tags >/dev/null 2>&1 && command -v ollama >/dev/null 2>&1; then
  OLLAMA_HOST=127.0.0.1:11434 nohup ollama serve >"$DATA_DIR/ollama.log" 2>&1 &
  echo $! >"$DATA_DIR/ollama.pid"
fi

# 2. Local PostgreSQL 16 (port 5433)
if [ ! -f "$PGDATA/PG_VERSION" ]; then
  "$PG_BIN/initdb" -D "$PGDATA" --auth=trust --no-sync >/dev/null
fi
if ! "$PG_BIN/pg_ctl" -D "$PGDATA" status >/dev/null 2>&1; then
  "$PG_BIN/pg_ctl" -D "$PGDATA" -o "-p 5433 -k $DATA_DIR -h 127.0.0.1" -l "$DATA_DIR/pg.log" start >/dev/null
fi
psql -h 127.0.0.1 -p 5433 -d postgres -v ON_ERROR_STOP=1 -c \
  "DO \$\$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'scopeguard') THEN CREATE ROLE scopeguard LOGIN; END IF; END \$\$;" >/dev/null
psql -h 127.0.0.1 -p 5433 -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = 'scopeguard'" | grep -q 1 \
  || createdb -h 127.0.0.1 -p 5433 -O scopeguard scopeguard

(cd "$ROOT/backend" && "$ROOT/.venv/bin/alembic" upgrade head >/dev/null)

# 3. Backend (FastAPI on 8000)
if ! curl -fsS http://127.0.0.1:8000/health >/dev/null 2>&1; then
  (cd "$ROOT/backend" && nohup "$ROOT/.venv/bin/uvicorn" app.main:create_app --factory --reload --host 127.0.0.1 --port 8000 >"$DATA_DIR/backend.log" 2>&1 &
   echo $! >"$DATA_DIR/backend.pid")
fi

# 4. Frontend (Vite on 5173)
if ! curl -fsS http://127.0.0.1:5173/ >/dev/null 2>&1; then
  (cd "$ROOT/frontend" && nohup npm run dev >"$DATA_DIR/frontend.log" 2>&1 &
   echo $! >"$DATA_DIR/frontend.pid")
fi

for _ in $(seq 1 15); do
  if curl -fsS http://127.0.0.1:8000/health/ready >/dev/null 2>&1 && curl -fsS http://127.0.0.1:5173/ >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

echo "ScopeGuard hazır:"
echo "  Panel:    http://localhost:5173"
echo "  API Docs: http://localhost:8000/docs"
echo "  Ollama:   http://127.0.0.1:11434"

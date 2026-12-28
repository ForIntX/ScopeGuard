#!/usr/bin/env bash
set -euo pipefail

MODEL="${OLLAMA_MODEL:-qwen2.5-coder:3b}"
OLLAMA_DIR="$HOME/.local"
OLLAMA_BIN="$OLLAMA_DIR/bin/ollama"
SERVICE_DIR="$HOME/.config/systemd/user"
SERVICE_FILE="$SERVICE_DIR/ollama.service"

export PATH="$OLLAMA_DIR/bin:$PATH"

if ! command -v ollama >/dev/null 2>&1; then
  echo "Ollama kuruluyor ($OLLAMA_DIR)..."
  mkdir -p "$OLLAMA_DIR"
  curl -fSL "https://ollama.com/download/ollama-linux-amd64.tar.zst" | tar --zstd -x -C "$OLLAMA_DIR"
fi

if ! grep -q '\.local/bin' "$HOME/.bashrc" 2>/dev/null; then
  printf '\nexport PATH="$HOME/.local/bin:$PATH"\n' >> "$HOME/.bashrc"
fi

if command -v systemctl >/dev/null 2>&1; then
  mkdir -p "$SERVICE_DIR"
  cat >"$SERVICE_FILE" <<'EOF'
[Unit]
Description=Ollama Local LLM Service
After=network-online.target

[Service]
ExecStart=%h/.local/bin/ollama serve
Environment=OLLAMA_HOST=127.0.0.1:11434
Restart=always
RestartSec=3

[Install]
WantedBy=default.target
EOF
  systemctl --user daemon-reload
  systemctl --user enable --now ollama.service
else
  OLLAMA_HOST=127.0.0.1:11434 nohup "$OLLAMA_BIN" serve >"$HOME/.local/share/ollama.log" 2>&1 &
fi

echo "Ollama servisi bekleniyor..."
for _ in $(seq 1 20); do
  if curl -fsS http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

echo "Model indiriliyor: $MODEL"
OLLAMA_HOST=127.0.0.1:11434 ollama pull "$MODEL"
echo "Hazır! Kurulu modeller:"
OLLAMA_HOST=127.0.0.1:11434 ollama list

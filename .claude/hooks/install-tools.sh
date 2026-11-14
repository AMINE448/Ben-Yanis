#!/usr/bin/env bash
# Installe les outils CLI utilisés par les skills du projet (Graphify, MarkItDown)
# s'ils manquent. Silencieux, et n'échoue jamais pour ne pas bloquer la session.
export PATH="$HOME/.local/bin:$PATH"
command -v uv >/dev/null 2>&1 || exit 0
command -v graphify >/dev/null 2>&1 || uv tool install -q graphifyy >/dev/null 2>&1 || true
command -v markitdown >/dev/null 2>&1 || uv tool install -q 'markitdown[all]' >/dev/null 2>&1 || true
if [ -n "$CLAUDE_ENV_FILE" ]; then echo 'export PATH="$HOME/.local/bin:$PATH"' >> "$CLAUDE_ENV_FILE"; fi
exit 0

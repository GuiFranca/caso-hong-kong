#!/usr/bin/env bash
# Bateria completa de validação + relatório em PDF.
# Uso: npm run validate [-- URL]   (padrão: o site publicado, com o servidor público do PeerJS)
set -euo pipefail
URL="${1:-https://caso-hong-kong.vercel.app}"
OUT="$(mktemp -d)"
DEST="docs/validacao"
mkdir -p "$DEST"
npx tsc -p tsconfig.core.json
npx vitest run --config vitest.core.config.ts --reporter=json --outputFile="$OUT/core.json" >/dev/null
BASE="$URL" SIGNAL=public SHOTS="$OUT/shots" node e2e/game.cjs
node e2e/report.cjs "$OUT" "$DEST/RELATORIO-VALIDACAO.pdf"
echo "Relatório: $DEST/RELATORIO-VALIDACAO.pdf"

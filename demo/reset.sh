#!/usr/bin/env bash
# Resetea el estado de demo de ¡Mío! para repetir el Golden Path.
# Limpia Product, Order, Payment, Token, FeedEvent y QvacSuggestion
# (incluye shippingAddress / trackingCode al borrar Orders) y vuelve a sembrar el catálogo.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
API="$ROOT/apps/api"

cd "$API"

echo "[demo/reset] aplicando migraciones…"
npx prisma migrate deploy

echo "[demo/reset] limpiando tablas y sembrando catálogo (~10 prendas)…"
node prisma/seed.mjs

echo "[demo/reset] listo."

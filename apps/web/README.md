# ¡Mío! — Frontend (`apps/web`)

## Arranque

```bash
cd apps/web
npm install
npm run dev
```

Abrí http://localhost:3000

## Rutas

- `/` — hub
- `/live/LIVE-01` — comprador (Golden Path)
- `/orders/[id]` — estados de pago / comprobante
- `/seller/live/LIVE-01` — feed vendedora + sugerencia QVAC

## Flags (`.env.local`)

```
NEXT_PUBLIC_API_URL=http://localhost:3001
NEXT_PUBLIC_USE_API_MOCK=true
NEXT_PUBLIC_USE_FILE_VIDEO=true
```

- Mock local: `USE_API_MOCK=true` (no necesitás API)
- Contra Karen: levantá `apps/api` en **puerto 3001** y poné `USE_API_MOCK=false`

```bash
cd apps/api
npm install
npx next dev -p 3001
```

Shapes alineados al contrato de Karen (**camelCase**: `productId`, `priceAtClaim`, etc.).

## Demo rápida

1. Live comprador → **LA QUIERO**
2. **VER MI ORDEN** → countdown + instrucciones
3. Con mock, la orden avanza sola hasta **TOKENIZED**
4. Panel vendedora → activity feed (+ bloque QVAC si hay sugerencia)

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
- `/live/LIVE-01` — comprador A
- `/live/LIVE-01?buyer=USER-53` — comprador B (cola)
- `/orders/[id]` — pago / cola / comprobante
- `/seller/live/LIVE-01` — feed vendedora + QVAC

## Flags (`.env.local`)

```
NEXT_PUBLIC_API_URL=http://localhost:3001
# o http://192.168.0.110:3001 (Karen LAN / ZeroTier)
NEXT_PUBLIC_USE_API_MOCK=true
NEXT_PUBLIC_USE_FILE_VIDEO=true
```

- Mock local: `USE_API_MOCK=true` (DoD de UI sin red)
- API real: `USE_API_MOCK=false` + `apps/api` en **:3001** (o IP de Karen)

```bash
cd apps/api
npm install
npx next dev -p 3001
```

## DoD cola (2 claims + 1 pago)

1. Seller `/seller/live/LIVE-01`
2. Comprador A → **LA QUIERO** → `PENDING_PAYMENT`
3. Comprador B → **LA QUIERO** → `QUEUED` + `queuePosition: 1`
4. Con mock WDK, A avanza a reserva → producto `RESERVED`, B → `PRODUCT_UNAVAILABLE`
5. Feed seller: `QUEUE_JOINED` / reserva en vivo

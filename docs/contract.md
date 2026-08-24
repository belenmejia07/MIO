# Contrato de API — "¡Mío!" (borrador Karen, para congelar en hora 0)

Basado en el doc de asignación de equipo. Cubre lo que Adri necesita para mockear ya: claim, orden, producto activo, eventos del feed. Si algo cambia con Leandro/Mateo, este archivo es la fuente de verdad — nadie inventa un shape aparte.

---

## Tipos base (`types.ts`)

```typescript
type ProductStatus =
  | "AVAILABLE"
  | "ACTIVE_IN_LIVE"
  | "PENDING_PAYMENT"
  | "RESERVED"
  | "SOLD"
  | "SHIPPED"
  | "DELIVERED";

type OrderStatus =
  | "CREATED"
  | "PENDING_PAYMENT"
  | "PAYMENT_DETECTED"
  | "PAYMENT_VALIDATING"
  | "PAID"
  | "TOKENIZING"
  | "TOKENIZED"
  | "READY_TO_SHIP"
  | "SHIPPED"
  | "DELIVERED"
  | "CANCELLED"
  | "EXPIRED"
  | "REFUNDED";

interface Product {
  id: string;
  type: string;       // ej. "camisa"
  brand: string;
  color: string;
  size: string;
  price: number;       // en USD₮
  status: ProductStatus;
  photo_url: string;
}

interface Order {
  id: string;
  productId: string;
  buyerId: string;            // manda Adri en /claim — id del usuario en el sistema
  buyerWallet: string | null; // null al crearse; se llena cuando llega payment_validated de Mateo
  priceAtClaim: number;       // snapshot, no cambia aunque el precio del producto cambie después
  status: OrderStatus;        // Prisma solo define PENDING_PAYMENT | PAID | EXPIRED como default — el resto de mi máquina de estados los seteo yo en el mismo campo string
  liveSessionId: string;
  expiresAt: string;          // ISO timestamp (created_at + 120s)
}

interface Payment {
  id: string;
  orderId: string;
  amount: number;
  txHash: string;
  token: string;      // "USDT"
  network: string;
  confirmed: boolean;
  timestamp: string;
}

interface TokenRecord {
  id: string;
  orderId: string;
  txHash: string;     // hash on-chain del token de reserva (A+D del doc)
  createdAt: string;
}

// Evento que aparece en el feed en vivo de la vendedora
interface FeedEvent {
  id: string;
  timestamp: string;       // ISO
  type:
    | "CLAIM_CREATED"
    | "ORDER_CREATED"
    | "PAYMENT_DETECTED"
    | "PAYMENT_VALIDATED"
    | "RESERVATION_CONFIRMED"
    | "TOKEN_GENERATED"
    | "ORDER_EXPIRED";
  orderId: string;
  productId: string;
  message: string;   // texto ya formateado, ej. "USER-52 reclamó PRENDA-023"
}
```

## ✅ Cerrado — decisión final de Leandro + confirmación de Adri

- `buyerWallet` es **nullable**. Adri manda `buyerId` en `POST /claim`; la wallet se rellena recién cuando llega `payment_validated` del agente de Mateo. Adri no cambia nada de su lado — el claim sigue siendo un solo botón.
- No hay tablas separadas de `Reservation` ni `Claim` — un "Claim" es un `Order` con `status: PENDING_PAYMENT`, una "Reservation" es un `Order` con `status: RESERVED` o `PAID`. Leandro ajusta `demo/reset.sh` para limpiar solo `Order`, `Payment` y `Token`.

---

## Endpoints

### `POST /claim`
Comprador aprieta `[LA QUIERO]`.

**Request**
```json
{ "productId": "PRENDA-023", "buyerId": "USER-52", "liveSessionId": "LIVE-01" }
```

**Response `200`** — devuelve el `Order` completo (`buyerWallet` va `null` hasta que llegue el pago):
```json
{
  "id": "ORDER-10045",
  "productId": "PRENDA-023",
  "buyerId": "USER-52",
  "buyerWallet": null,
  "priceAtClaim": 15,
  "status": "PENDING_PAYMENT",
  "liveSessionId": "LIVE-01",
  "expiresAt": "2026-08-22T15:44:34Z"
}
```

**Response `409`** — producto ya no disponible (alguien más ganó el lock):
```json
{ "error": "PRODUCT_NOT_AVAILABLE" }
```

### `GET /product/active?liveSessionId=LIVE-01`
Producto activo actual del live, para el panel de comprador y vendedora.

**Response `200`**
```json
{
  "id": "PRENDA-023",
  "type": "camisa",
  "brand": "Zara",
  "color": "azul",
  "size": "M",
  "price": 15,
  "status": "ACTIVE_IN_LIVE",
  "photo_url": "https://..."
}
```

### `GET /order/:id`
Polling desde la pantalla de estado del comprador (countdown, pago en curso, reserva confirmada, expirada).

**Response `200`** — mismo shape que la respuesta de `POST /claim`.

### `GET /live/:id/feed?since=<timestamp|cursor>`
Polling cada 1-2s desde el panel de la vendedora. Devuelve solo eventos nuevos desde `since` (para no reenviar el feed completo cada vez).

**Response `200`**
```json
{
  "events": [
    {
      "id": "evt_001",
      "timestamp": "2026-08-22T15:42:31Z",
      "type": "CLAIM_CREATED",
      "orderId": "ORDER-10045",
      "productId": "PRENDA-023",
      "message": "Alguien reclamó PRENDA-023"
    }
  ],
  "next_cursor": "2026-08-22T15:42:31Z"
}
```

### `POST /live/:id/active-product`
Vendedora marca qué producto está activo (manual o por sugerencia confirmada de QVAC).
```json
{ "productId": "PRENDA-023" }
```

### `POST /live/:id/qvac-suggestion` (lo manda el servicio de Luna)
Cada vez que el matcher de Luna procesa un frame y produce un resultado, lo empuja acá. El backend solo guarda la última sugerencia por `live_session_id` — no la persiste como historial, no decide nada con ella, solo la deja disponible para que la vendedora la vea.
```json
{
  "timestamp": "2026-08-22T15:41:02Z",
  "mode": "SUGGESTION",
  "candidate_products": [
    { "product_id": "PRENDA-023", "match_score": 0.82 }
  ]
}
```
`mode` es `AUTO_MATCH` (confidence ≥ 0.90), `SUGGESTION` (0.70-0.90) o `MANUAL_REQUIRED` (<0.70 o sin candidatos). El backend nunca auto-confirma nada con esto — la vendedora sigue confirmando manualmente vía `POST /live/:id/active-product`.

### `GET /live/:id/qvac-suggestion` (lo consume Adri, polling)
Devuelve la última sugerencia disponible para ese live, o `null` si todavía no hay ninguna.
```json
{
  "timestamp": "2026-08-22T15:41:02Z",
  "mode": "SUGGESTION",
  "candidate_products": [
    { "product_id": "PRENDA-023", "match_score": 0.82 }
  ]
}
```

### `GET /orders/:id/payment-instructions`
Para mostrar al comprador la dirección/monto exacto a pagar en la pantalla de "pago en curso".
```json
{ "wallet_address": "0x...", "amount": 15, "token": "USDT", "network": "sepolia" }
```

### `POST /api/webhooks/payment` (interno, lo llama `/wdk-agent` por HTTP local)
Recibe `payment_validated` / `payment_rejected` de Mateo — ver shapes más abajo.

---

## Flags de mock (`.env`)

```
MOCK_WDK=true       # simula webhook de pago validado sin backend real de Mateo
MOCK_QVAC=true       # simula candidate_products sin backend real de Belén/Luna
USE_FILE_VIDEO=true  # usa el MP4 fallback en vez de WebRTC
```

Mientras `MOCK_WDK=true`, `POST /claim` avanza automáticamente el `Order` de `PENDING_PAYMENT` → `PAID` → `TOKENIZED` con un `setTimeout` corto, para que Adri pueda ver el flujo completo sin esperar pagos reales.

## Ownership: timeout y conflicto de pagos simultáneos

Regla de oro del doc: "una sola fuente de verdad: backend/DB" — "la IA identifica, el backend decide, la blockchain confirma". Aplicado a esto:

- **El backend controla el `RESERVATION_TIMEOUT` de 120s**, vía `Order.expires_at`. El agente de Mateo no tiene temporizador propio; solo valida transacciones y emite eventos.
- **El backend resuelve first-valid-payment-wins**, no el agente. El agente de Mateo identifica a qué orden pendiente corresponde un pago por `buyer_wallet` + monto exacto, y emite `payment_validated` para *esa* orden en cuanto lo confirma — sin saber si hay otra orden compitiendo por el mismo producto. Cuando el backend recibe ese evento, revisa el estado del producto: si sigue bloqueado a favor de esa orden, la confirma (`RESERVED`); si el producto ya se le dio a otra orden, esta orden queda con pago recibido pero perdedora (ver nota abajo).
- **Nota / caso límite a documentar (no bloqueante para el MVP):** si dos compradores mandan pago real casi simultáneo, ambos tx quedan on-chain de verdad — no hay reversa. La orden perdedora queda marcada internamente (ej. `PAYMENT_RECEIVED_TOO_LATE`) para reembolso manual fuera del flujo automático. Para la demo esto no debería pasar porque solo una compradora manda pago real a la vez.

## Webhook de Mateo (`payment_validated` / `payment_rejected`)

Confirmado por Mateo — el payload real que manda el agente:

```typescript
interface PaymentValidatedEvent {
  order_id: string;
  product_id: string;
  amount: number;
  tx_hash: string;
  token_id: string;
  timestamp: string;    // ISO
  wallet: {
    buyer_wallet: string;
    seller_wallet: string;
  };
}

interface PaymentRejectedEvent {
  order_id: string;
  reason: "PAYMENT_INVALID" | "WRONG_TOKEN_OR_NETWORK";
  tx_hash?: string;      // si existe la tx pero no calza (ej. monto incorrecto)
  timestamp: string;
}
```

- Matching de la orden: Karen le pasa a Mateo `order_id`, `monto esperado` y la `address` de la vendedora al crear la orden (dependencia Dev1→Mateo). El agente cruza `buyer_wallet` + monto exacto contra esa orden pendiente — no necesita lógica de "vuelto" ni tolerancia de monto.
- `reason: PAYMENT_INVALID` = monto no calza. `reason: WRONG_TOKEN_OR_NETWORK` = token o red equivocados. Adri puede mostrar una alerta distinta en el chat según el `reason`.
---

## Estado del contrato

✅ Congelado con Leandro: Prisma, webhook por HTTP local a `POST /api/webhooks/payment`, archivo vive en `docs/contract.md`, `buyerWallet` nullable, sin tablas de `Reservation`/`Claim`.
✅ Congelado con Mateo: shape de `payment_validated`/`payment_rejected`, ownership del timeout y del conflicto.
✅ Congelado con Adri: mocks, feed por polling, orden de build, `buyerId` en vez de wallet en el claim.

**Sin puntos abiertos. Listo para codear `/claim` y el resto de los endpoints.**

## Mi tarea para el checkpoint de hora 6

Leandro no necesita mi DB lista para la hora 6 — necesita que mis rutas devuelvan **JSON quemado (mock estático)**, sin lógica real, para que él y Adri puedan probar contra la forma del contrato sin esperar a que termine la implementación real. Antes de esa hora tengo que tener las rutas arriba respondiendo con datos de ejemplo fijos.


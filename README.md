# ¡Mío! 🛍️

Plataforma de venta de ropa en vivo (*live shopping*) con reconocimiento
automático de prendas por visión artificial y pagos en USD₮ verificados
on-chain.

Proyecto desarrollado durante el hackathon **Crecimiento × Tether**
(22–23 de agosto de 2026).

---

## 🎯 ¿Qué hace "¡Mío!"?

Durante una transmisión en vivo, la vendedora muestra una prenda a la
cámara. El sistema:

1. **Detecta** la prenda con visión artificial (QVAC) — categoría, color,
   nivel de confianza.
2. **Matchea** esa detección contra el catálogo real de productos y decide
   si puede confirmar automáticamente, si necesita ayuda humana, o si no
   encuentra nada.
3. **Sugiere** el producto al backend, que se lo muestra a la vendedora en
   tiempo real para que confirme.
4. **Cobra** vía blockchain, con pagos en USD₮ verificados on-chain.

Principio de diseño central: **la IA identifica, el backend decide, la
blockchain confirma.** El sistema de matching nunca inventa precio ni
stock — esas decisiones siempre quedan del lado del backend / la vendedora.

---

## 👥 Equipo

| Dupla | Integrantes | Responsabilidad |
|---|---|---|
| Matching de productos + pipeline QVAC | Luna + Belén | Visión artificial y matching contra catálogo |
| Backend/core + Frontend/live | Karen + Adri | API central, transmisión en vivo, UI |
| WDK/pagos + Infra | Mateo + Leandro | Pagos on-chain (USD₮), infraestructura |

---

## 🗏 Arquitectura general

```
┌─────────────┐     frame + detección       ┌────────────────┐
│   Cámara /  │ ────────────────────────── ▶ │ QVAC Vision    │
│   Video     │                             │ (Belén) :8000  │
└─────────────┘                             └────────┬───────┘
                                                     │ POST /match
                                                     ▼
                                            ┌──────────────────┐
                                            │  Matcher Service │
                                            │  (Luna) :8002    │
                                            └────────┬─────────┘
                                                     │ POST /live/:id/qvac-suggestion
                                                     ▼
                                            ┌──────────────────┐
                                            │  Backend / Core  │
                                            │  (Karen) :3001   │
                                            └────────┬─────────┘
                                   ┌─────────────────┼─────────────────┐
                                   ▼                 ▼                 ▼
                         ┌─────────────────┐ ┌───────────────┐ ┌───────────────┐
                         │ Frontend Live   │ │ WDK / Pagos   │ │  Vendedora    │
                         │ (Adri) :3000    │ │(Mateo/Leandro)│ │  confirma     │
                         └─────────────────┘ └───────────────┘ └───────────────┘
```

---

## 📦 Estructura del repositorio

```
MIO/
├── apps/
│   ├── api/                  # Backend/core: Next.js + Prisma + PostgreSQL (Karen)
│   └── web/                  # Frontend live shopping: Next.js (Adri)
├── services/
│   ├── qvac/
│   │   ├── vision/           # Pipeline de visión QVAC (Belén)
│   │   └── matcher/          # Servicio de matching (Luna)
│   └── wdk-agent/            # Agente de pagos WDK sobre Sepolia (Mateo/Leandro)
├── demo/                     # Scripts de demo: reset del Golden Path, prueba de cola de claims
├── docs/
│   ├── contract.md           # Contratos y decisiones entre duplas
│   └── contracts/            # Contratos versionados (qvac-vision.contract.json)
├── brand/                    # Logo y wordmark
├── requirements.txt          # Dependencias Python (vision + matcher)
└── README.md
```

Cada servicio tiene su propio README con detalles de uso:
[`apps/web`](apps/web/README.md) ·
[`services/qvac/vision`](services/qvac/vision/README.md) ·
[`services/qvac/matcher`](services/qvac/matcher/README.md) ·
[`services/wdk-agent`](services/wdk-agent/README.md)

---

## 🧩 Servicio de matching

### Rol
Recibe la salida de QVAC (categoría + color + confianza) y la matchea
contra el catálogo real de productos, devolviendo candidatos al backend.
Nunca decide precio ni stock.

### Catálogo de productos
El matcher consume el catálogo real del backend (`GET /api/catalog`) y lo
cachea con un TTL corto, así nunca queda con stock desactualizado ni le
pega al backend en cada frame:

- `CATALOG_URL` — endpoint del catálogo (default `http://192.168.0.110:3001/api/catalog`)
- `CATALOG_TTL_SECONDS` — vida del cache (default `30`)

Si el backend está caído se conserva el último catálogo bueno; si nunca
hubo uno, todo sale `MANUAL_REQUIRED` hasta que el endpoint vuelva — el
servicio nunca se cae.

Campos del catálogo usados para matchear: `product_id`, `category`,
`color`, `status`. El campo `subtype` permite distinguir estilos dentro
de la misma `category`+`color` (ej. hoodie vs. cuello redondo).

### Normalización
El matcher normaliza automáticamente antes de comparar:
- **Tildes/acentos:** `"pantalón"` == `"pantalon"`
- **Género gramatical:** `"negra"` == `"negro"` (el catálogo usa femenino
  en algunas prendas; QVAC siempre manda masculino)
- **Mayúsculas/minúsculas**

### Contrato de entrada (Belén → matcher)

`POST /match`:

```json
{
  "session_id": "...",
  "frame_id": "...",
  "timestamp": "...",
  "category": "campera",
  "color": "negro",
  "confidence": 0.91
}
```

### Contrato de salida (matcher → backend)

```json
{
  "session_id": "...",
  "frame_id": "...",
  "status": "AUTO_MATCH | SUGGESTION | MANUAL_REQUIRED",
  "candidate_products": [
    {"product_id": "...", "match_score": 0.91}
  ],
  "reason": null
}
```

| Status | Condición |
|---|---|
| `AUTO_MATCH` | confidence ≥ 0.90 **y** un solo candidato |
| `SUGGESTION` | confidence entre 0.70–0.90, **o** ≥ 0.90 con más de un candidato |
| `MANUAL_REQUIRED` | confidence < 0.70, **o** sin match en catálogo |

### Endpoint hacia el backend

- `POST /live/:id/qvac-suggestion` — el matcher lo llama en cada frame
  procesado (fire-and-forget vía `BackgroundTasks`, no bloquea la
  respuesta a Belén).
- `GET /live/:id/qvac-suggestion` — el frontend hace polling para
  mostrarle la sugerencia a la vendedora en vivo.

---

## ⚙️ Instalación y ejecución local

### Requisitos
- Python 3.11+
- Node.js 20+
- PostgreSQL (solo para el backend con `MOCK_API=false`)

### Python (vision + matcher)

```bash
git clone https://github.com/Luugallego17/MIO.git
cd MIO

python -m venv venvmio
# Windows: venvmio\Scripts\Activate.ps1
# Linux/macOS: source venvmio/bin/activate

pip install -r requirements.txt
```

> ⚠️ El entorno virtual (`venvmio/`) nunca debe copiarse ni compartirse
> entre máquinas — sus ejecutables tienen grabadas rutas absolutas y se
> rompen al moverlos. Está en `.gitignore`: cada quien crea el suyo.

**Matcher** (puerto 8002):

```bash
cd services/qvac/matcher
# opcional: CATALOG_URL=http://<IP-del-backend>:3001/api/catalog
uvicorn api:app --host 127.0.0.1 --port 8002
```

Verificar que el catálogo cargó: `GET http://127.0.0.1:8002/health`
→ `{"status":"ok","catalog_size":<N>}`

**Vision** (puerto 8000, descarga el modelo la primera vez):

```bash
cd services/qvac/vision
uvicorn main:app --host 127.0.0.1 --port 8000
```

**Tests del matcher** (deben pasar 6/6):

```bash
python -m pytest services/qvac/matcher/test_matcher.py -v
```

### Backend (`apps/api`, puerto 3001)

```bash
cd apps/api
npm install
cp .env.example .env    # MOCK_API=true corre sin PostgreSQL
npx next dev -p 3001
```

### Frontend (`apps/web`, puerto 3000)

```bash
cd apps/web
npm install
cp .env.example .env.local
npm run dev
```

Rutas: `/` (hub), `/live/LIVE-01` (comprador),
`/seller/live/LIVE-01` (vendedora), `/orders/[id]` (pago/cola).

### Agente de pagos (`services/wdk-agent`)

```bash
cd services/wdk-agent
npm install
cp .env.example .env    # completar valores; MOCK_WDK=true simula pagos
node index.js
```

> 🔐 Los `.env` reales nunca se versionan (están en `.gitignore`) —
> solo los `.env.example`. Para la wallet de Sepolia usar únicamente
> seeds de prueba, sin fondos reales.

### Demo

```bash
demo/reset.sh                    # resetea el Golden Path y re-siembra el catálogo
node demo/concurrency-claim.mjs  # prueba la cola: 2 claims simultáneos al mismo producto
```

---

## ✅ Estado actual (integración end-to-end)

- Catálogo real del backend consumido con cache TTL (sin stock
  desactualizado), con normalización de tildes y género gramatical.
- Pipeline Belén → matcher → backend confirmado funcionando en la
  misma red.
- Cola de claims con promoción automática al vencer la ventana de pago.
- Pagos simulados (`MOCK_WDK=true`) o reales sobre Sepolia vía WDK.
- Tests del matcher: 6/6 pasando.

---

## 📄 Licencia

Proyecto desarrollado en el marco del hackathon Crecimiento × Tether.
Sin licencia formal definida — uso interno del equipo.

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
| Matching de productos + pipeline QVAC | **Luna** + Belén | Visión artificial y matching contra catálogo |
| Backend/core + Frontend/live | Karen + Adri | API central, transmisión en vivo, UI |
| WDK/pagos + Infra | Mateo + Leandro | Pagos on-chain (USD₮), infraestructura |

---

## 🗏 Arquitectura general

```
┌─────────────┐     frame + detección       ┌────────────────┐
│   Cámara /  │ ────────────────────────── ▶ │ QVAC Pipeline  │
│   Video     │                             │  (Belén)       │
└─────────────┘                             └────────┬───────┘
                                                     │ POST /match
                                                     ▼
                                            ┌──────────────────┐
                                            │  Matcher Service │
                                            │  (Luna)          │
                                            └────────┬─────────┘
                                                     │ POST /live/:id/qvac-suggestion
                                                     ▼
                                            ┌──────────────────┐
                                            │  Backend / Core  │
                                            │  (Karen)         │
                                            └────────┬─────────┘
                                   ┌─────────────────┼─────────────────┐
                                   ▼                 ▼                 ▼
                         ┌─────────────────┐ ┌──────────────┐ ┌───────────────┐
                         │ Frontend Live   │ │ WDK / Pagos  │ │  Vendedora    │
                         │ (Adri)          │ │(Mateo/Leandro)│ │  confirma     │
                         └─────────────────┘ └──────────────┘ └───────────────┘
```

---

## 📦 Estructura del repositorio

```
MIO/
├── services/
│   ├── qvac/
│   │   ├── matcher/                    # Servicio de matching (Luna)
│   │   │   ├── matcher.py              # Lógica pura de matching
│   │   │   ├── api.py                  # FastAPI: POST /match, GET /health
│   │   │   ├── suggestion_client.py    # Cliente hacia backend de Karen
│   │   │   ├── test_matcher.py         # Tests (6, todos pasando)
│   │   │   └── catalogo-prendas.json   # Catálogo demo local (referencia)
│   │   └── (pipeline de visión de Belén: main.py, frame_pipeline.py,
│   │        test_sdk.py, test_vision.py, imágenes de prueba)
│   └── wdk-agent/                      # Agente de pagos (Mateo/Leandro)
│       ├── index.js
│       ├── package.json
│       ├── package-lock.json
│       └── .env                        # Config de dev (placeholders, MOCK_WDK)
├── docs/
│   └── contracts/
│       └── qvac-vision.contract.json   # Contrato compartido de tipos
├── requirements.txt                    # Dependencias Python (matcher)
├── .gitignore
└── README.md                           # Este archivo
```

---

## 🧩 Servicio de matching

### Rol
Recibe la salida de QVAC (categoría + color + confianza) y la matchea
contra el catálogo real de productos, devolviendo candidatos al backend.
Nunca decide precio ni stock.

### Catálogo de productos
El matcher consume el catálogo real del backend de Karen en tiempo de
arranque:

```
GET http://<CATALOG_URL>/api/catalog
```

La variable de entorno `CATALOG_URL` define el host (default:
`http://192.168.0.110:3001`). Si el endpoint no está disponible, el
servicio degrada a catálogo vacío y devuelve `MANUAL_REQUIRED` para
todo hasta que el endpoint vuelva — nunca se cae.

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

### Contrato de salida (matcher → backend de Karen)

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

### Endpoint hacia Karen

- `POST /live/:id/qvac-suggestion` — el matcher lo llama en cada frame
  procesado (fire-and-forget vía `BackgroundTasks`, no bloquea la
  respuesta a Belén).
- `GET /live/:id/qvac-suggestion` — Adri hace polling para mostrarle la
  sugerencia a la vendedora en vivo.

---

## ⚙️ Instalación y ejecución local

### Requisitos
- Python 3.11
- Node.js (para el agente de pagos)
- Git

### Setup del matcher

```powershell
# Clonar el repo
git clone https://github.com/belenmejia07/MIO.git
cd MIO

# Crear y activar entorno virtual (siempre local a tu máquina)
python -m venv venvmio
venvmio\Scripts\Activate.ps1

# Instalar dependencias
pip install -r requirements.txt
```

> ⚠️ **Importante:** el entorno virtual (`venvmio/`) nunca debe copiarse
> ni compartirse entre máquinas — sus ejecutables tienen grabadas rutas
> absolutas y se rompen al moverlos. Está en `.gitignore`: cada quien
> crea el suyo con los comandos de arriba.

### Correr el servicio del matcher

```powershell
cd services/qvac/matcher
$env:CATALOG_URL = "http://<IP-del-backend>:3001/api/catalog"
uvicorn api:app --host 127.0.0.1 --port 8002
```

Verificar que el catálogo cargó correctamente:

```powershell
Invoke-WebRequest -Uri "http://127.0.0.1:8002/health" -UseBasicParsing | Select-Object -ExpandProperty Content
# Esperado: {"status":"ok","catalog_size":<N>}
```

### Correr los tests

```powershell
python -m pytest services\qvac\matcher\test_matcher.py -v
```

Deben pasar 6/6.

### Setup del agente de pagos (Mateo/Leandro)

```powershell
cd services/wdk-agent
npm install
```

Revisar `.env` antes de correr:

```env
WDK_RPC_URL="TU_URL_DE_PIMLICO_O_CANDIDE"
BACKEND_WEBHOOK_URL="http://localhost:3001/api/webhooks/payment"
MOCK_WDK=true   # true = pagos simulados, false = blockchain real (Sepolia testnet)
```

---

## ✅ Estado actual (integración end-to-end)

- Catálogo real de Karen consumido en tiempo de arranque (9 productos,
  múltiples categorías: camisa, pantalon, vestido, falda, campera,
  remera, blazer).
- Matching por categoría + color funcionando contra el catálogo real,
  con normalización de tildes y género gramatical.
- Pipeline Belén → matcher → backend de Karen confirmado funcionando
  en la misma red.
- Tests: 6/6 pasando.

---

## 📄 Licencia

Proyecto desarrollado en el marco del hackathon Crecimiento × Tether.
Sin licencia formal definida — uso interno del equipo.

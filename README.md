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
2. **Matchea** esa detección contra el catálogo de productos y decide si
   puede confirmar automáticamente, si necesita ayuda humana, o si no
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

## 🏗️ Arquitectura general

```
┌─────────────┐     frame + detección      ┌──────────────────┐
│   Cámara /  │ ─────────────────────────▶ │  QVAC Pipeline    │
│   Video     │                             │  (Belén)          │
└─────────────┘                             └────────┬──────────┘
                                                       │ POST /qvac/recognize-frame
                                                       ▼
                                             ┌──────────────────┐
                                             │  Matcher Service  │
                                             │  (Luna)           │
                                             └────────┬──────────┘
                                                       │ POST /live/:id/qvac-suggestion
                                                       ▼
                                             ┌──────────────────┐
                                             │  Backend / Core   │
                                             │  (Karen)          │
                                             └────────┬──────────┘
                                    ┌──────────────────┼──────────────────┐
                                    ▼                  ▼                  ▼
                          ┌─────────────────┐ ┌────────────────┐ ┌───────────────┐
                          │ Frontend Live    │ │  WDK / Pagos   │ │  Vendedora     │
                          │ (Adri)           │ │  (Mateo/Leandro)│ │  confirma      │
                          └─────────────────┘ └────────────────┘ └───────────────┘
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
│   │   │   ├── catalogo-prendas.json   # Catálogo demo (10 poleras)
│   │   │   └── validate_belen_output.py # Script local, NO se sube a git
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
├── requirements.txt                     # Dependencias Python (matcher)
├── .gitignore
└── README.md                            # Este archivo
```

---

## 🧩 Servicio de matching (mi parte — Luna)

### Rol
Recibe la salida de QVAC (categoría + color + confianza) y la matchea
contra el catálogo de productos, devolviendo candidatos al backend.

### Contrato de entrada (Belén → matcher)

`POST /qvac/recognize-frame` envía:

```json
{
  "session_id": "...",
  "frame_id": "...",
  "timestamp": "...",
  "category": "polera",
  "color": "gris",
  "confidence": 0.87
}
```

- Vocabulario alineado con el catálogo: categorías como `"polera"` (no
  `"remera"`/`"camisa"`), colores en minúsculas.
- Endpoint blindado por Belén: si QVAC no logra parsear una respuesta
  válida, reintenta una vez y si sigue fallando, degrada a
  `{"category": "desconocido", "color": "desconocido", "confidence": 0.0}`
  — nunca devuelve `None`, así que el matcher nunca recibe un 422.

> **Nota de alcance:** Belén también detecta "jean"/"pantalón", pero el
> catálogo demo son solo 10 poleras. Si aparece otra prenda en cámara, el
> resultado correcto es `MANUAL_REQUIRED` con `candidate_products: []` —
> no es un bug, es decisión de producto (ampliar catálogo es opcional).

### Contrato de salida (matcher → backend de Karen)

```json
{
  "status": "AUTO_MATCH | SUGGESTION | MANUAL_REQUIRED",
  "candidate_products": [
    {"product_id": "...", "match_score": 0.87}
  ],
  "reason": null
}
```

| Status | Condición |
|---|---|
| `AUTO_MATCH` | confidence ≥ 0.90 **y** un solo candidato |
| `SUGGESTION` | confidence entre 0.70–0.90, **o** ≥0.90 con más de un candidato (nunca auto-confirma si hay ambigüedad) |
| `MANUAL_REQUIRED` | confidence < 0.70, **o** sin match en catálogo |

### Endpoint hacia Karen (acordado)

- `POST /live/:id/qvac-suggestion` — el matcher lo llama en cada frame
  procesado (fire-and-forget vía `BackgroundTasks`, no bloquea la
  respuesta a Belén).
- `GET /live/:id/qvac-suggestion` — Adri hace polling para mostrarle la
  sugerencia a la vendedora en vivo.
- Payload usa el campo **`mode`** (no `status`, así lo pidió Karen) y
  **no incluye `timestamp`** (lo genera el backend al recibir el POST).
- El backend **nunca auto-confirma** — la vendedora siempre confirma
  manualmente con `POST /live/:id/active-product`.

### Campos del catálogo (`catalogo-prendas.json`)

Obligatorios para matchear:
- `product_id`
- `category`
- `subtype` — distingue estilos dentro de la misma `category`+`color`
  (ej. hoodie vs. cuello redondo). El catálogo demo tiene 2 hoodies
  grises y 2 cuello redondo negras a propósito, para forzar `SUGGESTION`
  y probar el desempate.

De referencia (no se usan para matchear, pero viajan en el catálogo):
`color`, `brand`, `size`, `price`, `status` (todas `"AVAILABLE"` en el
demo), `photo`.

> Cuando Karen exponga el endpoint real de catálogo, `load_catalog()` va
> a reemplazar la lectura del JSON local por el consumo de ese endpoint
> (no urgente, catálogo actual funciona para la demo).

---

## ⚙️ Instalación y ejecución local

### Requisitos
- Windows con PowerShell (probado en este entorno) o cualquier SO con
  Python 3.11
- Python 3.11
- Git

### Setup del entorno del matcher

```powershell
# Clonar el repo
git clone https://github.com/belenmejia07/MIO.git
cd MIO

# Crear y activar entorno virtual (¡siempre local a tu máquina!)
python -m venv venvmio
venvmio\Scripts\Activate.ps1

# Instalar dependencias
pip install -r requirements.txt
```

> ⚠️ **Importante:** un entorno virtual (`venvmio/`) **nunca** debe
> copiarse ni compartirse entre máquinas — sus ejecutables (`python.exe`,
> `pip.exe`) tienen grabadas rutas absolutas de la máquina donde se
> crearon y se rompen al moverlos. Por eso está en `.gitignore`: cada
> quien crea el suyo con los comandos de arriba.

### Correr el servicio del matcher

```powershell
cd services/qvac/matcher
uvicorn api:app --reload
```

### Correr los tests

```powershell
python -m pytest services\qvac\matcher\test_matcher.py -v
```

Deberían pasar 6/6.

### Conectarse al backend real (no localhost)

El matcher lee `BACKEND_URL` de una variable de entorno (fallback a
`localhost:8000` si no está seteada):

```powershell
$env:BACKEND_URL = "http://<IP-de-Karen>:3001"
```

> Si cambian de red/lugar (por ejemplo el día de la demo), hay que
> volver a setear esta variable con la IP correspondiente.

### Setup del agente de pagos (WDK — Mateo/Leandro)

```powershell
cd services/wdk-agent
npm install
```

Revisar `.env` antes de correr — variables relevantes:

```env
WDK_RPC_URL="TU_URL_DE_PIMLICO_O_CANDIDE"   # completar con URL real
BACKEND_WEBHOOK_URL="http://localhost:3001/api/webhooks/payment"
MOCK_WDK=true   # true = pagos simulados, false = blockchain real (Sepolia testnet)
```

---

## ✅ Estado probado (integración end-to-end)

- `matcher.py` / `api.py` probados localmente con `uvicorn`:
  - `polera gris` conf. 0.95 → `SUGGESTION` con 2 candidatos empatados
    (comportamiento esperado, por la ambigüedad intencional del catálogo)
  - `jean azul` conf. 0.95 → `MANUAL_REQUIRED`, sin match en catálogo
    (esperado, ver nota de alcance)
- Conectado contra la IP real de Karen en la misma red — **integración
  end-to-end confirmada y funcionando** (`[qvac-suggestion] enviado OK`
  en logs).

---

## 🛠️ Incidentes de git resueltos durante el hackathon

Documentado para que quede registro de qué pasó y por qué el historial
tiene commits grandes de "deletes"/restauraciones.

### 1. Entorno virtual y video subidos por error a `main`

Se había subido accidentalmente un `venvmio/` completo (cientos de
archivos) y un `video_test.mp4` a `main`. Se resolvió sacándolos del
tracking (`git rm --cached`, sin borrarlos del disco) y actualizando
`.gitignore`. Commit en `origin/main`.

### 2. Borrado accidental en `luna/qvac-matcher`

Un commit hecho directo sobre la rama de Luna (`6dfb93d`, de Belén) borró
sin querer:
- Los 7 archivos del matcher (`api.py`, `catalogo-prendas.json`,
  `matcher.py`, `suggestion_client.py`, `test_matcher.py`, `.gitignore`,
  `README.md` local de esa carpeta)
- `docs/contracts/qvac-vision.contract.json` (contrato compartido)
- Todo `services/wdk-agent/` (de Mateo/Leandro)

Nada de lo que Belén agregó en ese commit se tocó ni se borró. Se
restauraron los 14 archivos desde commits anteriores (sin revert ni
rebase — un commit nuevo encima que suma lo que faltaba) y se pusheó a
`origin/luna/qvac-matcher`. Tests re-verificados: 6/6 pasando después de
la recuperación.

### 3. Venv y video también en `luna/qvac-matcher`

El mismo commit de Belén había vuelto a meter un `venvmio/` completo en
la rama. Se aplicó el mismo fix que en `main`: `git rm --cached` sobre
`venvmio/` y `video_test.mp4`, y las mismas reglas agregadas al
`.gitignore` de la rama.

**Para quien clone el repo desde acá en adelante:** no vas a tener
`venvmio/` ni ese `.mp4` — es esperado, creá tu propio entorno virtual
con los pasos de la sección de instalación.

---

## 📋 Pendientes / próximos pasos

- [ ] Revisar comentarios de Karen en el PR de `luna/qvac-matcher`
- [ ] Testing con el pipeline real de Belén corriendo en vivo (no solo
      samples pegados a mano) — medir latencia y falsos positivos
- [ ] Reemplazar `load_catalog()` por el endpoint real de Karen cuando
      esté disponible (`GET /products` o similar)
- [ ] Confirmar `BACKEND_URL` correcto el día de la demo si cambia la red
- [ ] Evaluar si conviene ampliar el catálogo demo más allá de poleras
      (decisión de producto, no bloqueante)

---

## 📄 Licencia

Proyecto desarrollado en el marco del hackathon Crecimiento × Tether.
Sin licencia formal definida — uso interno del equipo.

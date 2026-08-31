# QVAC Matcher — "¡Mío!"

Servicio interno de matching de productos. Recibe la detección visual de
QVAC (pipeline de Belén) y la compara contra el catálogo de prendas para
sugerirle a la vendedora qué producto se está mostrando. Nunca decide
precio ni stock — eso siempre lo resuelve el backend con el `product_id`.

Regla de oro del proyecto: **la IA identifica, el backend decide, la
blockchain confirma.**

## Contenido

| Archivo | Qué es |
|---|---|
| `matcher.py` | Lógica pura de matching + niveles de confianza |
| `api.py` | Servicio FastAPI que expone `/match` por HTTP |
| `test_matcher.py` | Tests: falsos positivos, empate de score, confidence bajo, sin match |
| `catalogo-prendas.json` | Dataset de demo (10 poleras) |

## Instalar y correr

```bash
pip install fastapi uvicorn pydantic
uvicorn api:app --reload --port 8001
```

Health check:
```bash
curl http://localhost:8001/health
```

## Contrato de entrada (lo que manda Belén)

```json
POST /match
{
  "session_id": "LIVE-001",
  "frame_id": "frame-0042",
  "timestamp": "2026-08-22T15:42:31.204Z",
  "category": "polera",
  "color": "gris",
  "confidence": 0.87
}
```

## Contrato de salida (lo que consume el backend)

```json
{
  "session_id": "LIVE-001",
  "frame_id": "frame-0042",
  "status": "SUGGESTION",
  "candidate_products": [
    { "product_id": "PRENDA-004", "match_score": 0.87 }
  ],
  "reason": null
}
```

`status` es uno de:
- `AUTO_MATCH` — confidence ≥ 0.90 y un solo candidato en catálogo
- `SUGGESTION` — confidence 0.70–0.90, o ≥0.90 con más de un candidato (nunca se auto-confirma con ambigüedad)
- `MANUAL_REQUIRED` — confidence < 0.70, o sin coincidencias en catálogo

Contrato completo y versionado en `docs/contracts/qvac-vision.contract.json`.

## Correr los tests

```bash
pip install pytest
pytest test_matcher.py -v
```

## Catálogo

El catálogo se consume del endpoint real del backend (`CATALOG_URL`, por
defecto `http://192.168.0.110:3001/api/catalog`) y se cachea con un TTL
corto (`CATALOG_TTL_SECONDS`, por defecto 30s), así el matcher no queda
con stock desactualizado ni le pega al backend una vez por frame. Si el
backend está caído se conserva el último catálogo bueno; si nunca hubo
uno, todo sale `MANUAL_REQUIRED` hasta que el endpoint vuelva.
`catalogo-prendas.json` queda como dataset local para tests y pruebas
sueltas (`load_catalog(catalog_path=...)`).

## Pendiente (no bloquea el golden path)

- Confirmar con Belén que su salida real coincide con el contrato de entrada.

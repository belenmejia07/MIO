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

## Pendiente (no bloquea el golden path)

- Reemplazar `load_catalog()` (JSON local) por una llamada al catálogo real del backend, para no quedar con stock desactualizado.
- Confirmar con Belén que su salida real coincide con el contrato de entrada.

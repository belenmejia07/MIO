"""
api.py
Dupla IA -- "¡Mío!" -- Luna

Servicio interno FastAPI que expone el matching de productos.
El backend (Karen) le pega a este servicio por HTTP con la salida
de QVAC; nunca escribe directo a la DB ni decide precio/stock --
solo devuelve candidate_products.
"""

from fastapi import FastAPI
from pydantic import BaseModel, Field
from typing import List, Optional

from matcher import match_product, load_catalog

app = FastAPI(title="qvac-matcher", version="1.0")

# El catalogo se carga una vez al levantar el servicio. Si el backend
# es la fuente de verdad del catalogo (lo es), esto deberia reemplazarse
# por una llamada al endpoint de catalogo de Karen en vez de leer el
# JSON local -- queda marcado como TODO explicito.
CATALOG = load_catalog()


class Detection(BaseModel):
    """Contrato de entrada, definido en conjunto con Belén."""
    session_id: str
    frame_id: str
    timestamp: Optional[str] = None
    category: str
    color: str
    confidence: float = Field(ge=0.0, le=1.0)


class CandidateProduct(BaseModel):
    product_id: str
    match_score: float


class MatchResponse(BaseModel):
    """Contrato de salida, acordado con Karen (backend)."""
    session_id: str
    frame_id: str
    status: str  # AUTO_MATCH | SUGGESTION | MANUAL_REQUIRED
    candidate_products: List[CandidateProduct]
    reason: Optional[str] = None


@app.post("/match", response_model=MatchResponse)
def match(detection: Detection):
    result = match_product(
        {"category": detection.category, "color": detection.color, "confidence": detection.confidence},
        CATALOG,
    )
    return MatchResponse(
        session_id=detection.session_id,
        frame_id=detection.frame_id,
        status=result["status"],
        candidate_products=result["candidate_products"],
        reason=result.get("reason"),
    )


@app.get("/health")
def health():
    return {"status": "ok", "catalog_size": len(CATALOG)}

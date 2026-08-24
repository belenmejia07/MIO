"""
api.py
Dupla IA -- "¡Mío!" -- Luna

Servicio interno FastAPI que expone el matching de productos.
El backend (Karen) le pega a este servicio por HTTP con la salida
de QVAC; nunca escribe directo a la DB ni decide precio/stock --
solo devuelve candidate_products.
"""

from fastapi import FastAPI, BackgroundTasks
from pydantic import BaseModel, Field
from typing import List, Optional

from matcher import match_product, load_catalog
from suggestion_client import send_suggestion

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
def match(detection: Detection, background_tasks: BackgroundTasks):
    result = match_product(
        {"category": detection.category, "color": detection.color, "confidence": detection.confidence},
        CATALOG,
    )

    # Fire-and-forget hacia el backend de Karen: se envia DESPUES de que
    # esta funcion devuelva la respuesta a Belen, asi el POST a Karen
    # nunca agrega latencia al pipeline de reconocimiento. Si falla
    # (red caida, backend abajo), send_suggestion lo loguea y sigue --
    # no tumba este endpoint.
    #
    # Confirmado por Karen: no hay backend real de sesiones, live_session_id
    # es libre por convencion; fijo a "LIVE-01" para la demo.
    background_tasks.add_task(
        send_suggestion,
        live_session_id="LIVE-01",
        status=result["status"],
        candidate_products=result["candidate_products"],
        reason=result.get("reason"),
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

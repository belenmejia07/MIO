"""
api.py
Dupla IA -- "¡Mío!" -- Luna

Servicio interno FastAPI que expone el matching de productos.
El backend (Karen) le pega a este servicio por HTTP con la salida
de QVAC; nunca escribe directo a la DB ni decide precio/stock --
solo devuelve candidate_products.
"""

import os
import threading
import time

from fastapi import FastAPI, BackgroundTasks
from pydantic import BaseModel, Field
from typing import List, Optional

from matcher import match_product, load_catalog
from suggestion_client import send_suggestion

app = FastAPI(title="qvac-matcher", version="1.0")

# El backend de Karen es la fuente de verdad del catalogo, asi que se
# consume su endpoint real (load_catalog -> CATALOG_URL) en vez de leer
# el JSON local. Se cachea con un TTL corto: el matcher no queda con
# stock desactualizado, pero tampoco le pega al backend una vez por
# frame ni agrega esa latencia al pipeline de reconocimiento.
CATALOG_TTL_SECONDS = float(os.environ.get("CATALOG_TTL_SECONDS", "30"))

_catalog_lock = threading.Lock()
_catalog_cache = {"products": [], "fetched_at": 0.0}


def get_catalog():
    """
    Devuelve el catalogo actual, refrescandolo desde el backend cuando
    el cache supera CATALOG_TTL_SECONDS. Si el refresh falla (backend
    caido, timeout), se conserva el ultimo catalogo bueno; si nunca hubo
    uno (backend caido al arrancar), queda vacio y el matcher devuelve
    MANUAL_REQUIRED hasta que el endpoint vuelva.
    """
    with _catalog_lock:
        now = time.monotonic()
        if now - _catalog_cache["fetched_at"] >= CATALOG_TTL_SECONDS:
            products = load_catalog()
            # load_catalog devuelve [] tanto si el backend fallo como si
            # el catalogo esta realmente vacio; ante la duda se conserva
            # el ultimo catalogo bueno en vez de degradar a vacio.
            if products:
                _catalog_cache["products"] = products
            # fetched_at avanza aunque el fetch falle: si el backend esta
            # caido, se reintenta recien en la proxima ventana de TTL en
            # vez de comerse el timeout en cada frame.
            _catalog_cache["fetched_at"] = now
        return _catalog_cache["products"]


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
        get_catalog(),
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
    return {"status": "ok", "catalog_size": len(get_catalog())}

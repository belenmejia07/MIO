"""
Cliente para POST /live/:id/qvac-suggestion

Estado: LISTO PERO NO ACTIVADO en api.py hasta que Karen confirme
el nombre del campo (status vs mode). Cambiar FIELD_NAME abajo
cuando responda — es el único cambio necesario.
"""
import httpx
from datetime import datetime, timezone
from typing import Literal

# --- Config ---
BACKEND_BASE_URL = "http://localhost:8000"  # TODO: ajustar cuando tengan URL real de staging/demo
FIELD_NAME = "status"  # <-- si Karen confirma "mode", cambiar SOLO esta línea

SuggestionStatus = Literal["AUTO_MATCH", "SUGGESTION", "MANUAL_REQUIRED"]


async def send_suggestion(
    live_session_id: str,
    status: SuggestionStatus,
    candidate_products: list[dict],
    reason: str | None = None,
) -> bool:
    """
    Envía la sugerencia actual del matcher al backend.
    Se llama cada vez que api.py termina de procesar un frame
    (después de find_candidates() / match_product()).

    Devuelve True si el POST fue exitoso, False si falló
    (nunca debe tumbar el pipeline de matching por un fallo de red).
    """
    payload = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        FIELD_NAME: status,
        "candidate_products": candidate_products,
        # reason no está en el contrato de qvac-suggestion todavía,
        # se incluye por si Karen lo suma después (no rompe nada si lo ignora)
        "reason": reason,
    }

    url = f"{BACKEND_BASE_URL}/live/{live_session_id}/qvac-suggestion"

    try:
        async with httpx.AsyncClient(timeout=2.0) as client:
            response = await client.post(url, json=payload)
            response.raise_for_status()
            return True
    except httpx.HTTPError as e:
        # Log y seguir — una sugerencia perdida no es crítica,
        # la próxima llega en el siguiente frame procesado
        print(f"[qvac-suggestion] fallo al enviar: {e}")
        return False


# --- Ejemplo de uso dentro de api.py ---
"""
En tu endpoint POST /match, después de armar la respuesta:

    result = match_product(frame_data, catalog)
    
    # Fire-and-forget: no bloquear la respuesta al caller por esto
    asyncio.create_task(
        send_suggestion(
            live_session_id=live_session_id,  # viene de dónde? -> confirmar con Karen/Adri
            status=result["status"],
            candidate_products=result["candidate_products"],
            reason=result.get("reason"),
        )
    )
    
    return result
"""

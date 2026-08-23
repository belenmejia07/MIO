"""
Cliente para POST /live/:id/qvac-suggestion

Estado: confirmado con Karen (22/8) — campo "mode", sin timestamp
(lo genera el backend al recibir el POST). Listo para conectar a api.py.
"""
import httpx
import os
from typing import Literal

# --- Config ---
# BACKEND_URL se lee del entorno para no tener que tocar código ni volver
# a subir un commit cada vez que cambia (local -> staging -> demo).
# Si no está seteada, cae a localhost:8000 (útil para levantar api.py sola
# y ver que el flujo corre, aunque el POST real vaya a fallar con 404/
# connection refused si no hay nada escuchando ahí).
BACKEND_BASE_URL = os.environ.get("BACKEND_URL", "http://localhost:8000")
FIELD_NAME = "mode"  # confirmado con Karen 22/8 — el backend usa "mode", no "status"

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
        # timestamp NO se manda — confirmado con Karen: lo genera el backend
        # al recibir el POST, no acá.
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
            print(f"[qvac-suggestion] enviado OK a {url}", flush=True)
            return True
    except httpx.HTTPError as e:
        # Log y seguir — una sugerencia perdida no es crítica,
        # la próxima llega en el siguiente frame procesado
        print(f"[qvac-suggestion] fallo al enviar: {e}", flush=True)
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

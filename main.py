import asyncio
import json
import re
import tempfile
import os
import uuid
from datetime import datetime, timezone
from contextlib import asynccontextmanager

from fastapi import FastAPI, UploadFile, Form
from tetherto.qvac_sdk import Client, completion, load_model, unload_model
from tetherto.qvac_sdk.models import QWEN3_5_2B_MULTIMODAL_Q4_K_M, MMPROJ_QWEN3_5_2B_MULTIMODAL_Q8_0

state = {"client": None, "transport": None, "model_id": None}

PROMPT = (
    "Analiza la imagen de una prenda de ropa. "
    "IMPORTANTE: Respondé ÚNICAMENTE en español, sin ninguna palabra en inglés. "
    "Respondé SOLO con JSON, sin texto adicional, sin explicaciones, "
    'con este formato exacto: {"category": string, "color": string, "confidence": number entre 0 y 1}. '
    'El campo "category" debe ser EXACTAMENTE una de estas palabras en español: '
    '"polera", "pantalón", "jean", "vestido", "campera", "falda", "short", "buzo", "abrigo". '
    'Usá "polera" para cualquier remera, camiseta o playera de manga corta o larga. '
    "No traduzcas al inglés, no inventes otras categorías. "
    'El campo "color" debe ser EXACTAMENTE uno de estos colores en español: '
    '"negro", "blanco", "gris", "azul", "rojo", "beige", "verde", "amarillo", "marrón", "rosa", "morado", "naranja". '
    "Elegí el color de la lista más parecido al color real de la prenda. "
    "OBLIGATORIO: el JSON debe tener SIEMPRE los tres campos category, color y confidence. "
    "Nunca omitas confidence, es un campo obligatorio."
)


def extract_json(text: str):
    """Extrae el bloque JSON de la respuesta, descartando cualquier <think>...</think>."""
    if "</think>" in text:
        text = text.split("</think>")[-1]

    match = re.search(r'\{[^{}]*"category"[^{}]*\}', text, re.DOTALL)
    if not match:
        return None
    try:
        return json.loads(match.group())
    except json.JSONDecodeError:
        return None


async def _run_completion(history):
    """Corre una completion y devuelve (result_dict, raw_text)."""
    run = completion(
        state["transport"],
        model_id=state["model_id"],
        history=history,
        stream=False
    )
    final = await run.final
    result = extract_json(final.content_text)
    return result, final.content_text


@asynccontextmanager
async def lifespan(app: FastAPI):
    client = Client()
    await client.__aenter__()
    transport = client.transport

    def print_progress(p):
        print(f"Descargando {p.percentage:.0f}%", end="\r")

    model_id = await load_model(
        transport,
        model_src=QWEN3_5_2B_MULTIMODAL_Q4_K_M,
        model_config={
            "ctx_size": 4096,
            "projectionModelSrc": MMPROJ_QWEN3_5_2B_MULTIMODAL_Q8_0
        },
        on_progress=print_progress
    )
    print(f"\nModelo de visión cargado: {model_id}")

    state["client"] = client
    state["transport"] = transport
    state["model_id"] = model_id

    yield

    if state["model_id"]:
        await unload_model(state["transport"], state["model_id"])
    await client.__aexit__(None, None, None)


app = FastAPI(lifespan=lifespan)


@app.post("/qvac/recognize-frame")
async def recognize_frame(file: UploadFile, session_id: str = Form(...)):
    image_bytes = await file.read()

    suffix = os.path.splitext(file.filename or "frame.jpg")[1] or ".jpg"
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        tmp.write(image_bytes)
        tmp_path = tmp.name

    frame_id = f"frame-{uuid.uuid4().hex[:8]}"
    timestamp = datetime.now(timezone.utc).isoformat()

    try:
        history = [
            {
                "role": "user",
                "content": PROMPT,
                "attachments": [{"path": tmp_path}]
            }
        ]

        result = None
        raw_text = ""

        # Hasta 2 intentos: si falta confidence en el primero, reintentamos
        # una vez antes de degradar a fallback seguro.
        for attempt in range(2):
            result, raw_text = await _run_completion(history)
            if result is not None and result.get("confidence") is not None:
                break
            print(f"[intento {attempt + 1}] respuesta incompleta, raw: {raw_text[:300]}")

        # Fallback seguro: category, color y confidence son campos OBLIGATORIOS
        # (str, str, float) en el Detection de Luna (Pydantic, sin Optional).
        # Nunca mandamos None en ninguno de los tres -- rompería su validación
        # con un 422 y tumbaría el frame entero de su lado.
        if result is None or result.get("confidence") is None:
            category = (result.get("category") if result else None) or "desconocido"
            color = (result.get("color") if result else None) or "desconocido"
            return {
                "session_id": session_id,
                "frame_id": frame_id,
                "timestamp": timestamp,
                "category": category,
                "color": color,
                "confidence": 0.0,
                "error": "parse_failed_or_incomplete"
            }

        return {
            "session_id": session_id,
            "frame_id": frame_id,
            "timestamp": timestamp,
            "category": result.get("category") or "desconocido",
            "color": result.get("color") or "desconocido",
            "confidence": result.get("confidence"),
        }

    finally:
        os.unlink(tmp_path)


@app.get("/health")
async def health():
    return {"status": "ok", "model_loaded": state["model_id"] is not None}
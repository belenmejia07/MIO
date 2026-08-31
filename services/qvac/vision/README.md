# QVAC Vision — "¡Mío!"

Pipeline de visión artificial (dupla IA — Belén). Reconoce la prenda que
la vendedora muestra a cámara usando el SDK de QVAC con un modelo
multimodal local, y detecta intención de compra en mensajes de chat.

## Contenido

| Archivo | Qué es |
|---|---|
| `main.py` | Servicio FastAPI: `POST /qvac/recognize-frame`, `POST /qvac/detect-intent`, `GET /health` |
| `frame_pipeline.py` | Extrae frames de un video y los manda a reconocimiento + matcher |
| `test_sdk.py` | Smoke test del SDK de QVAC (modelo de texto) |
| `test_vision.py` | Smoke test del modelo multimodal con `test_prenda.jpg` |
| `test_prenda.jpg` | Imagen de prueba para el smoke test de visión |

## Correr el servicio de reconocimiento

```bash
cd services/qvac/vision
uvicorn main:app --host 127.0.0.1 --port 8000
```

Al arrancar descarga y carga el modelo multimodal (Qwen 3.5 2B); la
primera vez puede tardar varios minutos.

## Correr el pipeline de frames

`frame_pipeline.py` espera un `video_test.mp4` local (no se versiona,
está en `.gitignore`) y estos servicios levantados:

- Reconocimiento en `http://127.0.0.1:8000` (este servicio)
- Matcher en `http://127.0.0.1:8002` (`services/qvac/matcher`)

```bash
python frame_pipeline.py
```

## Smoke tests del SDK

```bash
python test_sdk.py     # texto
python test_vision.py  # multimodal, usa test_prenda.jpg
```

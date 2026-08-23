import cv2
import time
import requests
import tempfile
import os

RECOGNIZE_URL = "http://127.0.0.1:8000/qvac/recognize-frame"


def _send_frame(frame, session_id="LIVE-001") -> dict:
    """Guarda el frame como JPG temporal y lo manda al endpoint de reconocimiento."""
    with tempfile.NamedTemporaryFile(delete=False, suffix=".jpg") as tmp:
        cv2.imwrite(tmp.name, frame)
        tmp_path = tmp.name

    try:
        with open(tmp_path, "rb") as f:
            response = requests.post(
                RECOGNIZE_URL,
                files={"file": f},
                data={"session_id": session_id}
            )
        response.raise_for_status()
        return response.json()
    finally:
        os.unlink(tmp_path)


def extract_frame_on_demand(video_path: str, timestamp_sec: float | None = None) -> dict:
    """
    Extrae UN frame del video y lo manda a reconocer.
    Si no se pasa timestamp_sec, toma el frame actual (la posición donde
    quedó el video la última vez, útil para capturas "en vivo" simuladas).
    """
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise RuntimeError(f"No se pudo abrir el video: {video_path}")

    if timestamp_sec is not None:
        cap.set(cv2.CAP_PROP_POS_MSEC, timestamp_sec * 1000)

    ret, frame = cap.read()
    cap.release()

    if not ret:
        raise RuntimeError("No se pudo leer el frame del video")

    print(f"Frame extraído (t={timestamp_sec}s), enviando a reconocimiento...")
    return _send_frame(frame)


def sample_video_periodically(video_path: str, interval_sec: float = 2.5, max_frames: int | None = None):
    """
    Recorre el video entero, tomando un frame cada `interval_sec` segundos,
    y manda cada uno a reconocer. Simula el modo "cada 2-3s" sobre un video
    ya grabado (según USE_FILE_VIDEO del contrato).
    """
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise RuntimeError(f"No se pudo abrir el video: {video_path}")

    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    frame_interval = int(fps * interval_sec)

    results = []
    frame_count = 0
    sampled_count = 0

    while True:
        ret, frame = cap.read()
        if not ret:
            break

        if frame_count % frame_interval == 0:
            timestamp_sec = frame_count / fps
            print(f"\n--- Frame en t={timestamp_sec:.1f}s ---")
            try:
                result = _send_frame(frame)
                result["timestamp_sec"] = timestamp_sec
                results.append(result)
                print(result)
            except Exception as e:
                print(f"Error procesando frame: {e}")

            sampled_count += 1
            if max_frames and sampled_count >= max_frames:
                break

        frame_count += 1

    cap.release()
    return results


if __name__ == "__main__":
    VIDEO_PATH = "video_test.mp4"  # ajustá al path real del MP4 de fallback

    print("=== Modo on-demand (un solo frame) ===")
    result = extract_frame_on_demand(VIDEO_PATH, timestamp_sec=3.0)
    print("Resultado:", result)

    print("\n=== Modo periódico (cada 2.5s, primeros 5 frames) ===")
    results = sample_video_periodically(VIDEO_PATH, interval_sec=2.5, max_frames=5)
    print("\nTodos los resultados:", results)
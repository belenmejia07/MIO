import cv2
import time
import requests
import tempfile
import os

RECOGNIZE_URL = "http://127.0.0.1:8000/qvac/recognize-frame"
MATCH_URL = "http://127.0.0.1:8002/match"  # servicio de Luna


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


def _forward_to_matcher(detection: dict) -> dict | None:
    """
    Reenvía la detección de QVAC al matcher de Luna (/match).
    Si falla, lo loguea y sigue -- una sugerencia perdida no debe
    tumbar el pipeline de reconocimiento.
    """
    try:
        response = requests.post(MATCH_URL, json=detection, timeout=3.0)
        response.raise_for_status()
        return response.json()
    except requests.exceptions.RequestException as e:
        print(f"[matcher] fallo al reenviar a /match: {e}")
        return None


def extract_frame_on_demand(video_path: str, timestamp_sec: float | None = None, session_id: str = "LIVE-001") -> dict:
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
    detection = _send_frame(frame, session_id=session_id)

    print("QVAC detectó:", detection)
    match_result = _forward_to_matcher(detection)
    if match_result:
        print("Matcher devolvió:", match_result)

    return {"detection": detection, "match": match_result}


def sample_video_periodically(video_path: str, interval_sec: float = 2.5, max_frames: int | None = None, session_id: str = "LIVE-001"):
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
                detection = _send_frame(frame, session_id=session_id)
                detection["timestamp_sec"] = timestamp_sec
                print("QVAC detectó:", detection)

                match_result = _forward_to_matcher(detection)
                if match_result:
                    print("Matcher devolvió:", match_result)

                results.append({"detection": detection, "match": match_result})
            except Exception as e:
                print(f"Error procesando frame: {e}")

            sampled_count += 1
            if max_frames and sampled_count >= max_frames:
                break

        frame_count += 1

    cap.release()
    return results


if __name__ == "__main__":
    VIDEO_PATH = "video_test.mp4"

    print("=== Modo on-demand (un solo frame) ===")
    result = extract_frame_on_demand(VIDEO_PATH, timestamp_sec=3.0)

    print("\n=== Modo periódico (cada 2.5s, primeros 5 frames) ===")
    results = sample_video_periodically(VIDEO_PATH, interval_sec=2.5, max_frames=5)
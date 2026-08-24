"""
matcher.py
Dupla IA -- "¡Mío!" -- Luna

Toma la salida de QVAC (categoria, color, confidence) que entrega
Belen desde /qvac/recognize-frame, y la matchea contra el catalogo
de productos. Nunca decide precio ni stock -- eso vive en el backend.
"""
import json
import os
import unicodedata
import requests

CONFIDENCE_AUTO = 0.90
CONFIDENCE_SUGGEST = 0.70

CATALOG_URL = os.environ.get(
    "CATALOG_URL",
    "http://192.168.0.110:3001/api/catalog"
)


def _normalize(text):
    """
    Normaliza un string para comparacion: minusculas + sin tildes/acentos
    + genero gramatical homologado.
    Casos resueltos:
    - "pantalon" == "pantalon" (con o sin tilde de QVAC)
    - "negra" == "negro" (catalogo de Karen usa femenino en algunas prendas,
      QVAC manda siempre masculino)
    """
    sin_tildes = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    normalizado = sin_tildes.lower()
    # Homologar genero gramatical: femenino -> masculino para colores
    _GENERO = {
        "negra": "negro",
        "blanca": "blanco",
        "roja": "rojo",
        "azul": "azul",
        "verde": "verde",
        "gris": "gris",
        "beige": "beige",
        "rosada": "rosado",
        "violeta": "violeta",
        "amarilla": "amarillo",
        "naranja": "naranja",
    }
    return _GENERO.get(normalizado, normalizado)


def load_catalog(catalog_path=None, include_all=False):
    """
    Carga el catalogo de productos.

    - Si se pasa catalog_path (por ejemplo, en los tests), carga ese
      JSON local tal como antes.
    - Si no se pasa nada, consume el catalogo real del backend de Karen
      via CATALOG_URL. Si ese endpoint falla (caido, timeout, red, etc.),
      degrada a catalogo vacio en vez de tumbar el servicio -- el matcher
      va a devolver MANUAL_REQUIRED para todo hasta que el endpoint vuelva.
    """
    if catalog_path is not None:
        with open(catalog_path, "r", encoding="utf-8") as f:
            return json.load(f)

    params = {"all": "true"} if include_all else {}
    try:
        response = requests.get(CATALOG_URL, params=params, timeout=5)
        response.raise_for_status()
        return response.json()["products"]
    except (requests.RequestException, KeyError, ValueError) as e:
        print(f"[load_catalog] ERROR al consumir catalogo real: {e!r} -- degradando a catalogo vacio", flush=True)
        return []


def find_candidates(catalog, category, color):
    """
    Busca en el catalogo las prendas cuyo category+color coincidan
    con lo que detecto QVAC. Devuelve solo las que estan AVAILABLE.
    Compara normalizando tildes y mayusculas/minusculas (ver _normalize).
    """
    return [
        item
        for item in catalog
        if _normalize(item["category"]) == _normalize(category)
        and _normalize(item["color"]) == _normalize(color)
        and item["status"] == "AVAILABLE"
    ]


def match_product(detection, catalog):
    """
    Punto de entrada principal: recibe la deteccion de QVAC (contrato
    acordado con Belen) y devuelve el contrato de salida hacia el backend.
    detection: dict con "category", "color", "confidence"
    """
    category = detection["category"]
    color = detection["color"]
    confidence = detection["confidence"]

    if confidence < CONFIDENCE_SUGGEST:
        return {
            "status": "MANUAL_REQUIRED",
            "candidate_products": [],
            "reason": "confidence por debajo de 0.70 -- seleccion manual obligatoria",
        }

    candidates = find_candidates(catalog, category, color)
    if not candidates:
        return {
            "status": "MANUAL_REQUIRED",
            "candidate_products": [],
            "reason": f"sin match en catalogo para category={category}, color={color}",
        }

    # match_score: por ahora igual al confidence de QVAC para todos los
    # candidatos que empatan category+color (no hay senial para discriminar
    # mas -- p.ej. subtype/marca no son visualmente confiables). Si en el
    # futuro se agrega una senial extra (ej. texto OCR), este score puede
    # afinarse por candidato en vez de repetir el mismo valor.
    candidate_products = [
        {"product_id": item["product_id"], "match_score": confidence}
        for item in candidates
    ]

    if confidence >= CONFIDENCE_AUTO and len(candidate_products) == 1:
        return {"status": "AUTO_MATCH", "candidate_products": candidate_products}

    # Varios candidatos empatando (ej. dos hoodies grises) o confidence
    # en zona de sugerencia: nunca auto-confirmar, siempre requiere
    # confirmacion de la vendedora.
    return {"status": "SUGGESTION", "candidate_products": candidate_products}


if __name__ == "__main__":
    catalog = load_catalog()
    ejemplos = [
        {"category": "polera", "color": "gris", "confidence": 0.94},
        {"category": "polera", "color": "rojo", "confidence": 0.95},
        {"category": "polera", "color": "negro", "confidence": 0.80},
        {"category": "polera", "color": "verde", "confidence": 0.92},
        {"category": "polera", "color": "azul", "confidence": 0.55},
    ]
    for det in ejemplos:
        print("Deteccion QVAC:", det)
        print("Resultado:", json.dumps(match_product(det, catalog), indent=2, ensure_ascii=False))
        print("---")
"""
test_matcher.py
Dupla IA -- "¡Mío!" -- Luna

Cubre los 4 casos de testing definidos para el matching:
1. Falsos positivos (prendas parecidas, misma category+color)
2. Empate de score -> lista de candidatos, nunca auto-confirmar
3. Confidence bajo -> selección manual forzada
4. Dataset vacío / sin coincidencias -> candidate_products vacío explícito
"""

import pytest
from matcher import match_product, find_candidates


@pytest.fixture
def catalog():
    """Catálogo mínimo controlado para no depender del JSON completo
    y que cada test sea explícito sobre qué datos usa."""
    return [
        {"product_id": "PRENDA-001", "category": "polera", "color": "negro",
         "subtype": "cuello redondo", "size": "M", "status": "AVAILABLE"},
        {"product_id": "PRENDA-002", "category": "polera", "color": "negro",
         "subtype": "cuello redondo", "size": "L", "status": "AVAILABLE"},
        {"product_id": "PRENDA-004", "category": "polera", "color": "gris",
         "subtype": "hoodie", "size": "L", "status": "AVAILABLE"},
        {"product_id": "PRENDA-005", "category": "polera", "color": "gris",
         "subtype": "hoodie", "size": "M", "status": "AVAILABLE"},
        {"product_id": "PRENDA-009", "category": "polera", "color": "rojo",
         "subtype": "cropped", "size": "S", "status": "AVAILABLE"},
    ]


def test_falsos_positivos_no_confunde_por_color_y_tipo(catalog):
    """Dos poleras negras (distinta talla, mismo type+color) -- QVAC no
    ve la talla, así que el matcher NO debe elegir una sola al azar:
    debe devolver ambas como candidatas, nunca inventar cuál es."""
    detection = {"category": "polera", "color": "negro", "confidence": 0.93}
    result = match_product(detection, catalog)

    ids = {c["product_id"] for c in result["candidate_products"]}
    assert ids == {"PRENDA-001", "PRENDA-002"}
    assert result["status"] != "AUTO_MATCH", (
        "no debe auto-confirmar cuando hay más de una prenda que calza"
    )


def test_empate_de_score_devuelve_lista_nunca_auto_confirma(catalog):
    """Dos hoodies grises con confidence alto (>=0.90): aunque la
    confianza de QVAC sea alta, con 2+ candidatos el resultado debe
    ser SUGGESTION con lista, nunca AUTO_MATCH de uno solo."""
    detection = {"category": "polera", "color": "gris", "confidence": 0.95}
    result = match_product(detection, catalog)

    assert result["status"] == "SUGGESTION"
    assert len(result["candidate_products"]) == 2
    scores = {c["match_score"] for c in result["candidate_products"]}
    assert scores == {0.95}  # mismo score para ambos, ninguno "gana" arbitrariamente


def test_confidence_bajo_fuerza_seleccion_manual(catalog):
    """confidence < 0.70 -> MANUAL_REQUIRED sin importar que el color
    y categoría sí existan en el catálogo. No se intenta 'salvar' el match."""
    detection = {"category": "polera", "color": "rojo", "confidence": 0.55}
    result = match_product(detection, catalog)

    assert result["status"] == "MANUAL_REQUIRED"
    assert result["candidate_products"] == []
    assert "confidence" in result["reason"]


def test_sin_coincidencias_en_catalogo_devuelve_vacio_explicito(catalog):
    """Color/categoría que no existe en el catálogo -> candidate_products
    vacío de forma explícita, nunca un producto inventado."""
    detection = {"category": "polera", "color": "verde", "confidence": 0.92}
    result = match_product(detection, catalog)

    assert result["status"] == "MANUAL_REQUIRED"
    assert result["candidate_products"] == []
    assert result["reason"] is not None


def test_catalogo_vacio_no_rompe(catalog):
    """Caso extra: catálogo completamente vacío no debe lanzar excepción,
    debe degradar a MANUAL_REQUIRED igual que 'sin coincidencias'."""
    detection = {"category": "polera", "color": "negro", "confidence": 0.90}
    result = match_product(detection, [])

    assert result["status"] == "MANUAL_REQUIRED"
    assert result["candidate_products"] == []


def test_match_unico_con_confidence_alto_es_auto_match(catalog):
    """Caso feliz de control: un solo candidato + confidence >=0.90
    sí debe dar AUTO_MATCH (para no romper este camino al endurecer
    los otros tests)."""
    detection = {"category": "polera", "color": "rojo", "confidence": 0.95}
    result = match_product(detection, catalog)

    assert result["status"] == "AUTO_MATCH"
    assert len(result["candidate_products"]) == 1
    assert result["candidate_products"][0]["product_id"] == "PRENDA-009"

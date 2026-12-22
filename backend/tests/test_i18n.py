import ast
import re
from dataclasses import dataclass
from pathlib import Path

import pytest
from sqlalchemy import insert

from app import db
from app.i18n import LANGUAGES, pick_language, stage_label, t, using_language
from app.main import _http_message
from app.messages import MESSAGES, PHASE_LABELS, STAGE_LABELS
from app.services.cars import REQUIRED_AFTER_SOURCING, REQUIRED_TEXT_FIELDS
from app.services.pipeline import APP_NOTES
from app.stages import PHASES, SHIPMENT_NOTE, STAGE_KEYS
from tests.conftest import NOW

APP_DIR = Path(__file__).resolve().parent.parent / "app"
MISSING_FIELD_NAMES = ("VIN", "make", "model", "year", "supplier")
PLACEHOLDER = re.compile(r"\{(\w*)\}")
GERMAN = {"Accept-Language": "de-DE,de;q=0.9,en;q=0.8"}
SPANISH = {"Accept-Language": "es"}


@dataclass
class HeaderCase:
    header: str | None
    language: str


HEADER_CASES = [
    HeaderCase(None, "en"),
    HeaderCase("", "en"),
    HeaderCase("de", "de"),
    HeaderCase("es-ES,es;q=0.9", "es"),
    HeaderCase("fr-FR,fr;q=0.9", "en"),
    HeaderCase("fr,es;q=0.5,de;q=0.8", "de"),
    HeaderCase("en-GB", "en"),
    HeaderCase("de;q=bad,es;q=0.1", "es"),
]


@pytest.mark.parametrize("case", HEADER_CASES, ids=lambda c: str(c.header))
def test_the_language_comes_from_accept_language_with_an_english_fallback(case):
    assert pick_language(case.header) == case.language


def _module_constants(tree: ast.Module) -> dict[str, str]:
    return {
        target.id: node.value.value
        for node in tree.body
        if isinstance(node, ast.Assign) and isinstance(node.value, ast.Constant)
        for target in node.targets
        if isinstance(target, ast.Name) and isinstance(node.value.value, str)
    }


def _templates_in(path: Path) -> set[str]:
    tree = ast.parse(path.read_text())
    constants = _module_constants(tree)
    found: set[str] = set()
    for node in ast.walk(tree):
        if not (isinstance(node, ast.Call) and getattr(node.func, "id", None) == "t" and node.args):
            continue
        arg = node.args[0]
        if isinstance(arg, ast.Constant) and isinstance(arg.value, str):
            found.add(arg.value)
        elif isinstance(arg, ast.Name) and arg.id in constants:
            found.add(constants[arg.id])
    return found


def _not_found_subjects() -> set[str]:
    subjects: set[str] = set()
    for path in APP_DIR.rglob("*.py"):
        for node in ast.walk(ast.parse(path.read_text())):
            if isinstance(node, ast.Call) and getattr(node.func, "id", None) == "get_row":
                last = node.args[-1]
                if isinstance(last, ast.Constant) and isinstance(last.value, str):
                    subjects.add(last.value)
    return subjects


def _every_template() -> set[str]:
    written = {tpl for path in APP_DIR.rglob("*.py") for tpl in _templates_in(path)}
    dynamic = {
        *REQUIRED_TEXT_FIELDS.values(),
        *REQUIRED_AFTER_SOURCING.values(),
        *APP_NOTES,
        *MISSING_FIELD_NAMES,
        *(f"{subject} {{id}} was not found." for subject in _not_found_subjects()),
    }
    return written | dynamic


def test_every_message_the_api_writes_has_a_german_and_spanish_text():
    templates = _every_template()
    assert len(templates) > 100
    assert sorted(templates - MESSAGES.keys()) == []


def test_translations_keep_every_placeholder():
    wrong = [
        key
        for key, texts in MESSAGES.items()
        for text in texts
        if sorted(PLACEHOLDER.findall(text)) != sorted(PLACEHOLDER.findall(key)) or not text
    ]
    assert wrong == []


def test_every_stage_and_phase_has_a_name_in_each_language():
    for language in LANGUAGES:
        assert sorted(STAGE_LABELS[language]) == sorted(STAGE_KEYS)
        assert sorted(PHASE_LABELS[language]) == sorted(PHASES)


def test_messages_follow_the_language_and_fall_back_to_english():
    assert t("Car {id} was not found.", id=7) == "Car 7 was not found."
    with using_language("de"):
        assert t("Car {id} was not found.", id=7) == "Auto 7 wurde nicht gefunden."
        assert stage_label("customs") == "Zollabfertigung"
        assert t("A message nobody translated.") == "A message nobody translated."
    with using_language("es"):
        assert stage_label("arrived") == "Recibido"
    with using_language("fr"):
        assert stage_label("arrived") == "Arrived"


def test_a_rule_error_comes_back_in_the_requested_language(api, client):
    car = api.car()
    path = f"/api/cars/{car['id']}/move"
    body = {"to_stage": "paid"}
    english = client.post(path, json=body).json()["error"]["message"]
    german = client.post(path, json=body, headers=GERMAN).json()["error"]["message"]
    spanish = client.post(path, json=body, headers=SPANISH).json()["error"]["message"]
    french = client.post(path, json=body, headers={"Accept-Language": "fr"}).json()
    assert english == "A car moves one stage at a time. From Sourcing it can go to Purchased."
    assert (
        german == "Ein Auto wechselt immer nur um eine Stufe. Von Beschaffung kann es nach Gekauft."
    )
    assert spanish == "Un coche avanza de una etapa en una. Desde Búsqueda puede pasar a Comprado."
    assert french["error"]["message"] == english


def test_field_messages_come_back_in_the_requested_language(api, client):
    resp = client.post("/api/cars", json={"make": "", "model": "Golf"}, headers=GERMAN)
    error = resp.json()["error"]
    assert error["message"] == "Prüfen Sie die markierten Felder."
    assert error["fields"]["make"] == "Geben Sie die Marke ein."
    path = f"/api/cars/{api.car()['id']}/move"
    missing = client.post(path, json={}, headers=SPANISH).json()["error"]
    assert missing["message"] == "Revise los campos marcados."
    assert set(missing["fields"].values()) == {"Este campo es obligatorio."}
    wrong = client.post(path, json={"to_stage": ["x"]}, headers=GERMAN).json()["error"]
    assert set(wrong["fields"].values()) == {"Prüfen Sie diesen Wert."}


def test_not_found_comes_back_in_the_requested_language(client):
    resp = client.get("/api/cars/999", headers=SPANISH)
    assert resp.status_code == 404
    assert resp.json()["error"]["message"] == "No se encontró el coche 999."


def test_stage_and_phase_labels_follow_the_language(api, client):
    car = api.car()
    detail = api.ok(client.get(f"/api/cars/{car['id']}", headers=GERMAN))
    assert detail["stage_label"] == "Beschaffung"
    board = api.ok(client.get("/api/cars/board", headers=SPANISH))
    assert board["stages"][0]["label"] == "Búsqueda"
    assert [p["label"] for p in board["phases"]] == [
        "Compra",
        "Transporte",
        "Aduana",
        "Preparación",
        "Venta",
    ]
    moved = api.ok(client.post(f"/api/cars/{car['id']}/move", json={"to_stage": "purchased"}))
    timeline = api.ok(client.get(f"/api/cars/{moved['id']}/timeline", headers=GERMAN))
    assert timeline[0]["to_label"] == "Gekauft"
    assert timeline[-1]["note"] == "Auto hinzugefügt"


def _shipment_with_car(api, client) -> tuple[dict, dict]:
    ship = api.ok(
        client.post("/api/shipments", json={"reference": "TR-0142", "mode": "truck"}), 201
    )
    car = api.advance(api.car()["id"], "awaiting_pickup")
    api.ok(client.post(f"/api/shipments/{ship['id']}/cars/{car['id']}"))
    return ship, car


def test_the_shipment_note_shows_in_the_picked_language_for_new_events(api, client):
    ship, car = _shipment_with_car(api, client)
    body = {"to_stage": "in_transit", "note": "Fahrer: Emir"}
    api.ok(client.post(f"/api/shipments/{ship['id']}/move", json=body))
    path = f"/api/cars/{car['id']}/timeline"
    assert api.ok(client.get(path))[0]["note"] == "Moved with shipment TR-0142. Fahrer: Emir"
    german = api.ok(client.get(path, headers=GERMAN))[0]["note"]
    assert german == "Mit Sendung TR-0142 bewegt. Fahrer: Emir"
    spanish = api.ok(client.get(path, headers=SPANISH))[0]["note"]
    assert spanish == "Movido con el envío TR-0142. Fahrer: Emir"


def test_the_shipment_note_is_translated_for_events_saved_before_and_typed_notes_are_not(
    api, client, engine
):
    ship, car = _shipment_with_car(api, client)
    events = [
        {"note": SHIPMENT_NOTE.format(reference="TR-0142"), "shipment_id": ship["id"]},
        {"note": "Moved with shipment TR-0142 by hand", "shipment_id": ship["id"]},
        {"note": "Moved with shipment TR-0142", "shipment_id": None},
    ]
    with engine.begin() as conn:
        for event in events:
            conn.execute(
                insert(db.stage_events).values(
                    car_id=car["id"],
                    from_stage="awaiting_pickup",
                    to_stage="awaiting_pickup",
                    kind="move",
                    at=NOW,
                    **event,
                )
            )
    notes = [
        e["note"] for e in api.ok(client.get(f"/api/cars/{car['id']}/timeline", headers=GERMAN))
    ]
    assert notes[:3] == [
        "Moved with shipment TR-0142",
        "Moved with shipment TR-0142 by hand",
        "Mit Sendung TR-0142 bewegt",
    ]


@dataclass
class CancelCase:
    stage: str
    outcome: str
    english: str
    german: str
    spanish: str


CANCEL_CASES = [
    CancelCase(
        "reserved",
        "kept",
        "Reservation cancelled, deposit kept. Käufer abgesprungen",
        "Reservierung storniert, Anzahlung einbehalten. Käufer abgesprungen",
        "Reserva cancelada, señal retenida. Käufer abgesprungen",
    ),
    CancelCase(
        "sold",
        "refunded",
        "Sale cancelled, deposit refunded. Käufer abgesprungen",
        "Verkauf storniert, Anzahlung erstattet. Käufer abgesprungen",
        "Venta cancelada, señal devuelta. Käufer abgesprungen",
    ),
]


@pytest.mark.parametrize("case", CANCEL_CASES, ids=lambda c: f"{c.stage}-{c.outcome}")
def test_the_cancel_note_is_translated_and_the_typed_part_is_not(api, client, case):
    car = api.advance(api.car()["id"], case.stage)
    body = {"deposit_outcome": case.outcome, "note": "Käufer abgesprungen"}
    api.ok(client.post(f"/api/cars/{car['id']}/cancel-sale", json=body))
    path = f"/api/cars/{car['id']}/timeline"
    assert api.ok(client.get(path))[0]["note"] == case.english
    assert api.ok(client.get(path, headers=GERMAN))[0]["note"] == case.german
    assert api.ok(client.get(path, headers=SPANISH))[0]["note"] == case.spanish


def test_a_cancel_note_saved_before_is_translated(api, client, engine):
    car = api.car()
    with engine.begin() as conn:
        conn.execute(
            insert(db.stage_events).values(
                car_id=car["id"],
                from_stage="reserved",
                to_stage="listed",
                kind="cancel",
                note="Sale cancelled, deposit kept. Buyer left",
                at=NOW,
            )
        )
    events = api.ok(client.get(f"/api/cars/{car['id']}/timeline", headers=GERMAN))
    assert events[0]["note"] == "Verkauf storniert, Anzahlung einbehalten. Buyer left"


def test_the_shipment_note_stays_translated_after_the_shipment_is_deleted(api, client):
    ship, car = _shipment_with_car(api, client)
    api.ok(client.post(f"/api/shipments/{ship['id']}/move", json={"to_stage": "in_transit"}))
    api.ok(client.delete(f"/api/shipments/{ship['id']}/cars/{car['id']}"))
    assert client.delete(f"/api/shipments/{ship['id']}").status_code == 204
    events = api.ok(client.get(f"/api/cars/{car['id']}/timeline", headers=GERMAN))
    shipment_event = next(e for e in events if e["to_stage"] == "in_transit")
    assert shipment_event["note"] == "Mit Sendung TR-0142 bewegt"
    assert shipment_event["shipment"] is None


@pytest.mark.parametrize("typed", ["Car added", "Restored to Sourcing"])
def test_a_typed_move_note_that_matches_an_app_note_stays_as_typed(api, client, typed):
    car = api.car()
    api.ok(
        client.post(f"/api/cars/{car['id']}/move", json={"to_stage": "purchased", "note": typed})
    )
    events = api.ok(client.get(f"/api/cars/{car['id']}/timeline", headers=GERMAN))
    assert events[0]["note"] == typed
    assert events[-1]["note"] == "Auto hinzugefügt"


def test_framework_http_errors_come_back_in_the_requested_language(client):
    not_allowed = client.put("/api/health", headers=SPANISH)
    assert not_allowed.status_code == 405
    assert not_allowed.json()["error"]["message"] == (
        "Esta acción no está permitida en esta dirección."
    )


@pytest.mark.parametrize(
    "case",
    [
        (404, "Diese Adresse wurde nicht gefunden."),
        (418, "Die Anfrage konnte nicht bearbeitet werden (Status 418)."),
    ],
    ids=lambda c: str(c[0]),
)
def test_other_framework_http_errors_are_translated(case):
    status, german = case
    with using_language("de"):
        assert _http_message(status) == german

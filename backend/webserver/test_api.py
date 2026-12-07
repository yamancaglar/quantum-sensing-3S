import csv
import io
import zipfile

import pytest

from app import create_app


@pytest.fixture
def client():
    return create_app().test_client()


def test_health(client):
    r = client.get("/api/v1/health")
    assert r.status_code == 200 and r.json["status"] == "ok"


def test_sweeps_pagination(client):
    r = client.get("/api/v1/sweeps?limit=5&offset=2")
    assert [s["id"] for s in r.json["sweeps"]] == [3, 4, 5, 6, 7]


def test_sweep_detail(client):
    r = client.get("/api/v1/sweeps/1")
    assert len(r.json["points"]) == r.json["sweep"]["n_points"] == 141


def test_sweep_404_is_json(client):
    r = client.get("/api/v1/sweeps/99999")
    assert r.status_code == 404 and "error" in r.json


def test_measurements_range(client):
    r = client.get("/api/v1/measurements?from=2026-11-24T12:00:00.000Z&to=2026-11-24T12:00:04.000Z")
    assert len(r.json["measurements"]) == 3


def test_latest(client):
    r = client.get("/api/v1/measurements/latest")
    assert r.json["sweep_id"] == 300


def test_bad_limit(client):
    assert client.get("/api/v1/measurements?limit=abc").status_code == 400
    assert client.get("/api/v1/measurements?limit=0").status_code == 400


def _export(client, query=""):
    r = client.get(f"/api/v1/export{query}")
    assert r.status_code == 200, r.json
    zf = zipfile.ZipFile(io.BytesIO(r.data))
    read = lambda name: list(csv.reader(io.StringIO(zf.read(name).decode())))
    return r, zf, read("sweeps.csv"), read("points.csv")


def test_export_all(client):
    r, zf, sweeps, points = _export(client)
    assert r.mimetype == "application/zip"
    assert r.headers["Content-Disposition"].startswith("attachment; filename=sweeps_export_")
    assert sorted(zf.namelist()) == ["points.csv", "sweeps.csv"]
    assert sweeps[0] == ["sweep_id", "b_mt", "started_at", "freq_start_hz", "freq_stop_hz",
                         "freq_step_hz", "n_points", "power_dbm", "measured_at", "f_minus_hz",
                         "f_plus_hz", "contrast", "linewidth_hz", "fit_ok"]
    assert points[0] == ["sweep_id", "idx", "freq_hz", "adc_raw", "voltage"]
    assert len(sweeps) - 1 == 300 and len(points) - 1 == 42300


def test_export_sweep_ids(client):
    _, _, sweeps, points = _export(client, "?sweep_id=3&sweep_id=7")
    assert [row[0] for row in sweeps[1:]] == ["3", "7"]
    assert len(points) - 1 == 282 and {row[0] for row in points[1:]} == {"3", "7"}


def test_export_time_range_inclusive(client):
    _, _, sweeps, _ = _export(
        client, "?from=2026-11-24T12:00:00.000Z&to=2026-11-24T12:00:04.000Z")
    assert [row[0] for row in sweeps[1:]] == ["1", "2", "3"]


def test_export_filters_combine_with_and(client):
    r = client.get("/api/v1/export?sweep_id=1&from=2026-11-24T12:00:02.000Z")
    assert r.status_code == 404 and r.json["error"] == "no sweeps match the filters"


def test_export_bad_sweep_id(client):
    r = client.get("/api/v1/export?sweep_id=abc")
    assert r.status_code == 400 and "error" in r.json


def test_export_unknown_sweep_id_rejects_request(client):
    r = client.get("/api/v1/export?sweep_id=1&sweep_id=99999")
    assert r.status_code == 404 and "99999" in r.json["error"]

"""API routes. The UI talks only to these; it never touches the database."""
import csv
import io
import zipfile
from datetime import datetime, timezone

from flask import Blueprint, abort, jsonify, request, send_file

from db import get_db

bp = Blueprint("api", __name__, url_prefix="/api/v1")

MEAS_COLS = "timestamp, sweep_id, b_mt, f_minus_hz, f_plus_hz, contrast, linewidth_hz, fit_ok"
MAX_LIMIT = 1000


def _int_arg(name, default, lo=0, hi=None):
    raw = request.args.get(name)
    if raw is None:
        return default
    try:
        val = int(raw)
    except ValueError:
        abort(400, description=f"'{name}' must be an integer")
    if val < lo or (hi is not None and val > hi):
        abort(400, description=f"'{name}' out of range")
    return val


def _rows(cur):
    return [dict(r) for r in cur.fetchall()]


@bp.get("/health")
def health():
    get_db().execute("SELECT 1").fetchone()
    return jsonify(status="ok", db="reachable")


@bp.get("/sweeps")
def list_sweeps():
    limit = _int_arg("limit", 100, 1, MAX_LIMIT)
    offset = _int_arg("offset", 0)
    since = request.args.get("since")
    sql, args = "SELECT * FROM sweeps", []
    if since:
        sql += " WHERE started_at >= ?"
        args.append(since)
    sql += " ORDER BY started_at LIMIT ? OFFSET ?"
    args += [limit, offset]
    return jsonify(sweeps=_rows(get_db().execute(sql, args)))


@bp.get("/sweeps/<int:sweep_id>")
def get_sweep(sweep_id):
    db = get_db()
    sweep = db.execute("SELECT * FROM sweeps WHERE id = ?", (sweep_id,)).fetchone()
    if sweep is None:
        abort(404, description="sweep not found")
    points = db.execute(
        "SELECT idx, freq_hz, adc_raw, voltage FROM sweep_points "
        "WHERE sweep_id = ? ORDER BY idx", (sweep_id,))
    return jsonify(sweep=dict(sweep), points=_rows(points))


@bp.get("/measurements")
def list_measurements():
    limit = _int_arg("limit", 100, 1, MAX_LIMIT)
    clauses, args = [], []
    if request.args.get("from"):
        clauses.append("timestamp >= ?")
        args.append(request.args["from"])
    if request.args.get("to"):
        clauses.append("timestamp <= ?")
        args.append(request.args["to"])
    where = f" WHERE {' AND '.join(clauses)}" if clauses else ""
    sql = f"SELECT {MEAS_COLS} FROM measurements{where} ORDER BY timestamp LIMIT ?"
    return jsonify(measurements=_rows(get_db().execute(sql, args + [limit])))


@bp.get("/measurements/latest")
def latest_measurement():
    row = get_db().execute(
        f"SELECT {MEAS_COLS} FROM measurements ORDER BY timestamp DESC LIMIT 1"
    ).fetchone()
    if row is None:
        abort(404, description="no measurements yet")
    return jsonify(dict(row))


SWEEP_EXPORT_COLS = (
    "sweep_id", "b_mt", "started_at", "freq_start_hz", "freq_stop_hz", "freq_step_hz",
    "n_points", "power_dbm", "measured_at", "f_minus_hz", "f_plus_hz", "contrast",
    "linewidth_hz", "fit_ok",
)
POINT_EXPORT_COLS = ("sweep_id", "idx", "freq_hz", "adc_raw", "voltage")


def _sweep_id_args():
    ids = []
    for raw in request.args.getlist("sweep_id"):
        try:
            ids.append(int(raw))
        except ValueError:
            abort(400, description="'sweep_id' must be an integer")
    return sorted(set(ids))


def _csv_text(header, rows):
    buf = io.StringIO()
    writer = csv.writer(buf, lineterminator="\n")
    writer.writerow(header)
    writer.writerows(rows)  # None is written as an empty cell
    return buf.getvalue()


@bp.get("/export")
def export():
    """ZIP with sweeps.csv (sweep + fit) and points.csv (raw sweep points)."""
    db = get_db()
    ids = _sweep_id_args()
    clauses, args = [], []
    if ids:
        marks = ",".join("?" * len(ids))
        found = {r[0] for r in db.execute(f"SELECT id FROM sweeps WHERE id IN ({marks})", ids)}
        missing = [i for i in ids if i not in found]
        if missing:
            abort(404, description=f"unknown sweep_id(s): {', '.join(map(str, missing))}")
        clauses.append(f"s.id IN ({marks})")
        args += ids
    if request.args.get("from"):
        clauses.append("s.started_at >= ?")
        args.append(request.args["from"])
    if request.args.get("to"):
        clauses.append("s.started_at <= ?")
        args.append(request.args["to"])
    where = f" WHERE {' AND '.join(clauses)}" if clauses else ""

    sweeps = db.execute(
        "SELECT s.id, m.b_mt, s.started_at, s.freq_start_hz, s.freq_stop_hz, s.freq_step_hz, "
        "s.n_points, s.power_dbm, m.timestamp, m.f_minus_hz, m.f_plus_hz, m.contrast, "
        "m.linewidth_hz, m.fit_ok "
        f"FROM sweeps s LEFT JOIN measurements m ON m.sweep_id = s.id{where} "
        "ORDER BY s.started_at", args).fetchall()
    if not sweeps:
        abort(404, description="no sweeps match the filters")
    points = db.execute(
        "SELECT p.sweep_id, p.idx, p.freq_hz, p.adc_raw, p.voltage "
        f"FROM sweep_points p JOIN sweeps s ON s.id = p.sweep_id{where} "
        "ORDER BY s.started_at, p.sweep_id, p.idx", args)

    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("sweeps.csv", _csv_text(SWEEP_EXPORT_COLS, sweeps))
        zf.writestr("points.csv", _csv_text(POINT_EXPORT_COLS, points))
    out.seek(0)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    return send_file(out, mimetype="application/zip", as_attachment=True,
                     download_name=f"sweeps_export_{stamp}.zip")

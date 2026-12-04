import os
import sqlite3
import uuid
from datetime import datetime

from flask import (Flask, g, jsonify, render_template, request,
                   send_from_directory)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "collecte.db")
UPLOAD_DIR = os.path.join(BASE_DIR, "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 8 * 1024 * 1024  # photos 8 Mo max

ALLOWED_EXT = {"jpg", "jpeg", "png", "webp"}
STATUTS = ["en attente", "en cours", "collecté"]


# ---------- Base de données ----------
def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
    return g.db


@app.teardown_appcontext
def close_db(_exc):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db():
    db = sqlite3.connect(DB_PATH)
    db.executescript(
        """
        CREATE TABLE IF NOT EXISTS signalements (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            quartier TEXT NOT NULL,
            description TEXT,
            type_dechet TEXT NOT NULL,
            latitude REAL,
            longitude REAL,
            photo TEXT,
            statut TEXT NOT NULL DEFAULT 'en attente',
            client_id TEXT UNIQUE,
            cree_le TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS passages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            quartier TEXT NOT NULL,
            jour TEXT NOT NULL,
            heure TEXT NOT NULL
        );
        """
    )
    if db.execute("SELECT COUNT(*) FROM passages").fetchone()[0] == 0:
        db.executemany(
            "INSERT INTO passages (quartier, jour, heure) VALUES (?,?,?)",
            [
                ("Tsinga", "Lundi", "07:00"),
                ("Mvog-Ada", "Mardi", "07:30"),
                ("Biyem-Assi", "Mercredi", "06:30"),
                ("Bastos", "Jeudi", "08:00"),
                ("Mendong", "Vendredi", "07:00"),
                ("Essos", "Samedi", "07:30"),
            ],
        )
    db.commit()
    db.close()


# ---------- Pages ----------
@app.route("/")
def accueil():
    return render_template("index.html")


@app.route("/signaler")
def signaler():
    return render_template("signaler.html")


@app.route("/signalements")
def liste():
    return render_template("liste.html")


@app.route("/planning")
def planning():
    return render_template("planning.html")


@app.route("/hors-ligne")
def hors_ligne():
    return render_template("offline.html")


# ---------- API ----------
@app.route("/api/signalements", methods=["GET"])
def api_liste():
    rows = get_db().execute(
        "SELECT * FROM signalements ORDER BY id DESC LIMIT 200"
    ).fetchall()
    return jsonify([dict(r) for r in rows])


@app.route("/api/signalements", methods=["POST"])
def api_creer():
    quartier = (request.form.get("quartier") or "").strip()
    type_dechet = (request.form.get("type_dechet") or "").strip()
    if not quartier or not type_dechet:
        return jsonify(error="Quartier et type de déchet obligatoires"), 400

    client_id = request.form.get("client_id") or str(uuid.uuid4())
    db = get_db()
    existant = db.execute(
        "SELECT id FROM signalements WHERE client_id=?", (client_id,)
    ).fetchone()
    if existant:  # évite les doublons lors de la synchronisation
        return jsonify(id=existant["id"], doublon=True), 200

    def to_float(v):
        try:
            return float(v)
        except (TypeError, ValueError):
            return None

    photo_name = None
    f = request.files.get("photo")
    if f and f.filename:
        ext = f.filename.rsplit(".", 1)[-1].lower()
        if ext in ALLOWED_EXT:
            photo_name = f"{uuid.uuid4().hex}.{ext}"
            f.save(os.path.join(UPLOAD_DIR, photo_name))

    cur = db.execute(
        """INSERT INTO signalements
           (quartier, description, type_dechet, latitude, longitude,
            photo, client_id, cree_le)
           VALUES (?,?,?,?,?,?,?,?)""",
        (
            quartier,
            (request.form.get("description") or "").strip(),
            type_dechet,
            to_float(request.form.get("latitude")),
            to_float(request.form.get("longitude")),
            photo_name,
            client_id,
            datetime.now().strftime("%Y-%m-%d %H:%M"),
        ),
    )
    db.commit()
    return jsonify(id=cur.lastrowid), 201


@app.route("/api/signalements/<int:sid>/statut", methods=["POST"])
def api_statut(sid):
    statut = (request.json or {}).get("statut")
    if statut not in STATUTS:
        return jsonify(error="Statut invalide"), 400
    db = get_db()
    db.execute("UPDATE signalements SET statut=? WHERE id=?", (statut, sid))
    db.commit()
    return jsonify(ok=True)


@app.route("/api/passages")
def api_passages():
    rows = get_db().execute(
        "SELECT quartier, jour, heure FROM passages ORDER BY id"
    ).fetchall()
    return jsonify([dict(r) for r in rows])


@app.route("/uploads/<path:name>")
def uploads(name):
    return send_from_directory(UPLOAD_DIR, name)


# ---------- PWA : le service worker doit être servi à la racine ----------
@app.route("/sw.js")
def service_worker():
    resp = send_from_directory(os.path.join(BASE_DIR, "static", "js"), "sw.js")
    resp.headers["Service-Worker-Allowed"] = "/"
    resp.headers["Cache-Control"] = "no-cache"
    return resp


# Initialise la base au chargement (nécessaire avec gunicorn sur Render)
init_db()

if __name__ == "__main__":
    # host 0.0.0.0 : permet de tester depuis le téléphone sur le même Wi-Fi
    app.run(host="0.0.0.0", port=5000, debug=True)

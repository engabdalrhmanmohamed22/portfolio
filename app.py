"""
Abdalrahman Aldessouki — portfolio, dynamic edition.

Flask app that serves the site and the 3D architecture data.
Content lives in data/*.json; contact messages land in instance/contact.sqlite3.
No database server, no build step: `python app.py` and open http://127.0.0.1:5000
"""

from __future__ import annotations

import json
import os
import re
import sqlite3
import threading
import time
from datetime import datetime, timezone

from flask import (
    Flask,
    Response,
    abort,
    g,
    jsonify,
    render_template,
    request,
    url_for,
)

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
DATA_DIR = os.path.join(BASE_DIR, "data")

app = Flask(__name__)
app.config.update(
    JSON_SORT_KEYS=False,
    JSON_AS_ASCII=False,
    MAX_CONTENT_LENGTH=64 * 1024,
)

# --------------------------------------------------------------------------
# data files (re-read when they change, so editing JSON needs no restart)
# --------------------------------------------------------------------------

_cache: dict[str, object] = {"stamp": None, "data": None}
_cache_lock = threading.Lock()


def _stamp() -> tuple:
    out = []
    for name in ("profile.json", "projects.json", "scenes.json"):
        path = os.path.join(DATA_DIR, name)
        st = os.stat(path)
        out.append((name, st.st_mtime_ns, st.st_size))
    return tuple(out)


def load_data(force: bool = False) -> dict:
    """Return {"profile": ..., "projects": ..., "scenes": ...}."""
    with _cache_lock:
        stamp = _stamp()
        if force or _cache["stamp"] != stamp or _cache["data"] is None:
            with open(os.path.join(DATA_DIR, "profile.json"), encoding="utf-8") as fh:
                profile = json.load(fh)
            with open(os.path.join(DATA_DIR, "projects.json"), encoding="utf-8") as fh:
                projects = json.load(fh)
            with open(os.path.join(DATA_DIR, "scenes.json"), encoding="utf-8") as fh:
                scenes = json.load(fh)
            _cache["data"] = {"profile": profile, "projects": projects, "scenes": scenes}
            _cache["stamp"] = stamp
        return _cache["data"]  # type: ignore[return-value]


def project_list(projects: dict) -> list[dict]:
    return [projects["projects"][slug] for slug in projects["order"]]


# --------------------------------------------------------------------------
# template helpers
# --------------------------------------------------------------------------

_ESCAPES = {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}


def _esc(text: str) -> str:
    return "".join(_ESCAPES.get(ch, ch) for ch in str(text))


def render_runs(runs) -> str:
    """Render a paragraph written as runs.

    A run is either plain text, {"b": "..."} for bold, or
    {"n": 190, "suffix": "+"} for a number that counts up on scroll.
    Everything is escaped; the only markup produced here is ours.
    """
    out = []
    for run in runs or []:
        if isinstance(run, str):
            out.append(_esc(run))
        elif "b" in run:
            out.append("<strong>" + _esc(run["b"]) + "</strong>")
        elif "n" in run:
            suffix = _esc(run.get("suffix", ""))
            out.append(
                '<span class="count" data-count="%d" data-suffix="%s">%d%s</span>'
                % (int(run["n"]), suffix, int(run["n"]), suffix)
            )
    return "".join(out)


app.jinja_env.filters["runs"] = render_runs

FAVICON_SVG = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">'
    '<rect width="32" height="32" rx="8" fill="#11141C"/>'
    '<path d="M9 23 16 9l7 14" fill="none" stroke="#CBA36B" stroke-width="2.4" '
    'stroke-linecap="round" stroke-linejoin="round"/></svg>'
)


def site_context(static_mode: bool = False, depth: int = 0) -> dict:
    """URLs for one page.

    Served by Flask they are absolute; in the static export they are relative to
    the page, so the same files work at a domain root and at /portfolio/.
    """
    data = load_data()
    slugs = data["projects"]["order"]
    if static_mode:
        up = "../" * depth
        base = up or "./"
        return {
            "home_href": base,
            "asset_prefix": base + "static/",
            "icon_href": base + "favicon.svg",
            "contact_action": "#contact",
            "static_mode": True,
            "project_urls": {slug: base + "project/" + slug + "/" for slug in slugs},
        }
    return {
        "home_href": "/",
        "asset_prefix": "/static/",
        "icon_href": "/favicon.svg",
        "contact_action": "/api/contact",
        "static_mode": False,
        "project_urls": {slug: "/project/" + slug for slug in slugs},
    }


@app.context_processor
def inject_site():
    data = load_data()
    return {
        "profile": data["profile"],
        "projects": project_list(data["projects"]),
        "scene_meta": {
            key: {
                "slug": scene.get("slug", key),
                "title": scene.get("title", ""),
                "kicker": scene.get("kicker", ""),
                "kind": scene.get("kind", "project"),
            }
            for key, scene in data["scenes"]["scenes"].items()
            if scene.get("kind") in ("project", "overview")
        },
        "year": datetime.now().year,
        "page_config": {
            "roles": data["profile"]["hero"]["roles"],
            "form": {
                "sending": data["profile"]["contact"]["form"]["sending"],
                "success": data["profile"]["contact"]["form"]["success"],
                "error": data["profile"]["contact"]["form"]["error"],
            },
            "contact_email": next(
                (link["href"][7:] for link in data["profile"]["contact"]["links"]
                 if link["href"].startswith("mailto:")),
                "",
            ),
        },
    }


# --------------------------------------------------------------------------
# contact storage
# --------------------------------------------------------------------------

DB_NAME = "contact.sqlite3"
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$")
_POSTS: dict[str, list[float]] = {}
_POSTS_LOCK = threading.Lock()
RATE_LIMIT = 6
RATE_WINDOW = 600.0


def db_path() -> str:
    os.makedirs(app.instance_path, exist_ok=True)
    return os.path.join(app.instance_path, DB_NAME)


def get_db() -> sqlite3.Connection:
    if "db" not in g:
        g.db = sqlite3.connect(db_path(), timeout=10)
        g.db.row_factory = sqlite3.Row
    return g.db


@app.teardown_appcontext
def close_db(_exc):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db() -> None:
    with sqlite3.connect(db_path()) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS messages (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                name        TEXT NOT NULL,
                email       TEXT NOT NULL,
                message     TEXT NOT NULL,
                created_at  TEXT NOT NULL,
                remote_addr TEXT,
                user_agent  TEXT
            )
            """
        )
        conn.commit()


def rate_limited(key: str) -> bool:
    now = time.time()
    with _POSTS_LOCK:
        hits = [t for t in _POSTS.get(key, []) if now - t < RATE_WINDOW]
        if len(hits) >= RATE_LIMIT:
            _POSTS[key] = hits
            return True
        hits.append(now)
        _POSTS[key] = hits
        return False


# --------------------------------------------------------------------------
# pages
# --------------------------------------------------------------------------


@app.route("/")
def index():
    data = load_data()
    return render_template(
        "index.html",
        page="home",
        **site_context(),
        scenes=data["scenes"]["scenes"],
        icons=data["scenes"]["icons"],
        scene_order=data["scenes"]["order"],
    )


@app.route("/project/<slug>")
def project_page(slug: str):
    data = load_data()
    project = data["projects"]["projects"].get(slug)
    if not project:
        abort(404)
    scene = data["scenes"]["scenes"].get(project["scene"])
    if not scene:
        abort(404)
    others = [p for p in project_list(data["projects"]) if p["slug"] != slug]
    return render_template(
        "project.html",
        page="project",
        **site_context(),
        project=project,
        scene=scene,
        others=others,
        scenes=data["scenes"]["scenes"],
        icons=data["scenes"]["icons"],
    )


# --------------------------------------------------------------------------
# api
# --------------------------------------------------------------------------


@app.route("/api/profile")
def api_profile():
    return jsonify(load_data()["profile"])


@app.route("/api/projects")
def api_projects():
    return jsonify(load_data()["projects"])


@app.route("/api/scenes")
def api_scenes():
    scenes = load_data()["scenes"]
    return jsonify(
        {
            "version": scenes.get("version", 1),
            "order": scenes["order"],
            "icons": scenes["icons"],
            "scenes": scenes["scenes"],
        }
    )


@app.route("/api/scene/<slug>")
def api_scene(slug: str):
    scenes = load_data()["scenes"]["scenes"]
    for scene in scenes.values():
        if scene.get("slug") == slug or scene.get("id") == slug:
            return jsonify(scene)
    return jsonify({"error": "unknown scene", "slug": slug}), 404


@app.route("/api/contact", methods=["POST"])
def api_contact():
    payload = request.get_json(silent=True)
    if payload is None:
        payload = request.form.to_dict()

    name = str(payload.get("name", "")).strip()
    email = str(payload.get("email", "")).strip()
    message = str(payload.get("message", "")).strip()

    errors = {}
    if not name or len(name) > 120:
        errors["name"] = "Please add your name."
    if not email or not EMAIL_RE.match(email) or len(email) > 200:
        errors["email"] = "That email address does not look right."
    if not message or len(message) > 5000:
        errors["message"] = "Please add a short message (up to 5000 characters)."
    if errors:
        return jsonify({"ok": False, "errors": errors}), 400

    key = request.headers.get("X-Forwarded-For", request.remote_addr or "?").split(",")[0].strip()
    if rate_limited(key):
        return jsonify({"ok": False, "error": "Too many messages just now. Try again in a few minutes."}), 429

    init_db()
    db = get_db()
    cur = db.execute(
        "INSERT INTO messages (name, email, message, created_at, remote_addr, user_agent) "
        "VALUES (?, ?, ?, ?, ?, ?)",
        (
            name,
            email,
            message,
            datetime.now(timezone.utc).isoformat(timespec="seconds"),
            key,
            (request.headers.get("User-Agent") or "")[:300],
        ),
    )
    db.commit()
    return jsonify({"ok": True, "id": cur.lastrowid}), 201


@app.route("/healthz")
def healthz():
    data = load_data()
    return jsonify(
        {
            "status": "ok",
            "scenes": len(data["scenes"]["scenes"]),
            "projects": len(data["projects"]["order"]),
            "database": os.path.relpath(db_path(), BASE_DIR),
        }
    )


@app.route("/favicon.svg")
def favicon():
    return Response(FAVICON_SVG, mimetype="image/svg+xml")


@app.route("/robots.txt")
def robots():
    return Response("User-agent: *\nAllow: /\n", mimetype="text/plain")


# --------------------------------------------------------------------------
# errors
# --------------------------------------------------------------------------


def _wants_json() -> bool:
    return request.path.startswith("/api/") or request.accept_mimetypes.best == "application/json"


@app.errorhandler(404)
def not_found(_err):
    if _wants_json():
        return jsonify({"error": "not found", "path": request.path}), 404
    return render_template("404.html", page="404", **site_context()), 404


@app.errorhandler(405)
def method_not_allowed(_err):
    if _wants_json():
        return jsonify({"error": "method not allowed", "path": request.path}), 405
    return render_template("404.html", page="404", **site_context()), 405


@app.errorhandler(413)
def too_large(_err):
    return jsonify({"ok": False, "error": "That message is too long."}), 413


init_db()

if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    print("\n  Portfolio running at http://127.0.0.1:%d\n" % port)
    app.run(host="127.0.0.1", port=port, debug=False)

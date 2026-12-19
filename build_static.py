"""
Export the portfolio to plain static files for GitHub Pages (or any static host).

    python build_static.py

Writes dist/:

    index.html
    project/<slug>/index.html
    static/...                     css, js, images
    api/scenes.json                the same payload the live /api/scenes returns
    api/scene/<slug>.json
    api/projects.json
    api/profile.json
    favicon.svg
    404.html
    .nojekyll                      stops GitHub Pages running Jekyll

Every URL in the output is relative, so dist/ works at a domain root
(https://example.com/) and under a project path
(https://engabdalrhmanmohamed22.github.io/portfolio/).

The Flask app is untouched: this only reads the same data and templates.
"""

from __future__ import annotations

import json
import os
import shutil

from app import FAVICON_SVG, app, load_data, site_context
from flask import render_template

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
DIST = os.path.join(BASE_DIR, "dist")
STATIC = os.path.join(BASE_DIR, "static")


def scene_payload() -> dict:
    scenes = load_data()["scenes"]
    return {
        "version": scenes.get("version", 1),
        "order": scenes["order"],
        "icons": scenes["icons"],
        "scenes": scenes["scenes"],
    }


def inline_json(payload: dict) -> str:
    """JSON that is safe to drop inside a <script> element."""
    return json.dumps(payload, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")


def write(path: str, text: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(text)
    print("  %-42s %6d bytes" % (os.path.relpath(path, DIST), len(text.encode("utf-8"))))


def build() -> None:
    if os.path.isdir(DIST):
        shutil.rmtree(DIST)
    os.makedirs(DIST)

    data = load_data()
    scenes_all = data["scenes"]["scenes"]
    icons = data["scenes"]["icons"]
    projects = data["projects"]
    payload = scene_payload()
    scene_json = inline_json(payload)

    print("Rendering pages into %s" % DIST)

    with app.app_context():
        html = render_template(
            "index.html",
            page="home",
            scenes=scenes_all,
            icons=icons,
            scene_order=data["scenes"]["order"],
            scene_json=scene_json,
            **site_context(static_mode=True, depth=0),
        )
        write(os.path.join(DIST, "index.html"), html)

        for slug in projects["order"]:
            project = projects["projects"][slug]
            scene = scenes_all[project["scene"]]
            others = [p for p in (projects["projects"][s] for s in projects["order"]) if p["slug"] != slug]
            html = render_template(
                "project.html",
                page="project",
                project=project,
                scene=scene,
                others=others,
                scenes=scenes_all,
                icons=icons,
                scene_json=scene_json,
                **site_context(static_mode=True, depth=2),
            )
            write(os.path.join(DIST, "project", slug, "index.html"), html)

        html = render_template(
            "404.html",
            page="404",
            scene_json=None,
            **site_context(static_mode=True, depth=0),
        )
        write(os.path.join(DIST, "404.html"), html)

    # static assets, unchanged
    shutil.copytree(STATIC, os.path.join(DIST, "static"))
    print("  %-42s %6d files" % ("static/", sum(len(f) for _, _, f in os.walk(os.path.join(DIST, "static")))))

    write(os.path.join(DIST, "favicon.svg"), FAVICON_SVG)
    write(os.path.join(DIST, ".nojekyll"), "")

    # the API as flat files, for anyone who wants the data
    write(os.path.join(DIST, "api", "scenes.json"), json.dumps(payload, ensure_ascii=False, indent=1))
    write(os.path.join(DIST, "api", "projects.json"), json.dumps(projects, ensure_ascii=False, indent=1))
    write(os.path.join(DIST, "api", "profile.json"), json.dumps(data["profile"], ensure_ascii=False, indent=1))
    for key, scene in scenes_all.items():
        slug = scene.get("slug")
        if not slug:
            continue
        write(os.path.join(DIST, "api", "scene", slug + ".json"), json.dumps(scene, ensure_ascii=False, indent=1))

    total = sum(len(files) for _, _, files in os.walk(DIST))
    print("\nDone: %d files in %s" % (total, DIST))
    print("Preview it locally with:  python -m http.server 8000 --directory dist")
    print("Then open:                http://127.0.0.1:8000/")


if __name__ == "__main__":
    build()

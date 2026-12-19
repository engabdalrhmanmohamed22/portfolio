# Abdalrahman Aldessouki — portfolio (Flask)

A dynamic, multi-file version of the portfolio. No static HTML file to keep
re-uploading: the pages are templates, the content is JSON, and the 3D
architecture scenes are drawn from data served by the app.

```
portfolio3d/
├─ app.py                  Flask app: pages, JSON API, contact endpoint
├─ build_static.py         exports the whole site to dist/ for GitHub Pages
├─ .github/workflows/pages.yml   builds and publishes dist/ on every push
├─ DEPLOY.md               step-by-step: get the public link
├─ requirements.txt        flask==3.1.3
├─ run.bat                 Windows: one double-click
├─ run.sh                  macOS / Linux: ./run.sh
├─ data/
│  ├─ profile.json         all page copy: hero, about, services, skills, education, contact
│  ├─ projects.json        the three projects: cards, chips, links, descriptions
│  └─ scenes.json          the 3D graphs: nodes, edges, zones, flows, node descriptions, icons
├─ templates/
│  ├─ base.html            shell: head, nav, footer, the full-page scene overlay
│  ├─ index.html           home page, every section
│  ├─ project.html         one project page (its scene plus a text list of every node)
│  └─ 404.html
├─ static/
│  ├─ css/style.css        all styling, plain CSS, no framework
│  ├─ js/scene3d.js        the 3D viewer (projection, orbit, zoom, node picking)
│  ├─ js/app.js            page behaviour, overlay controller, contact form
│  └─ img/profile.jpg
└─ instance/
   └─ contact.sqlite3      created on first run: contact messages
```

## Publish it (public link)

`build_static.py` renders the same pages into `dist/` with no server needed, and
`.github/workflows/pages.yml` publishes that folder to GitHub Pages on every
push. The result is a link you can send to anyone:
`https://engabdalrhmanmohamed22.github.io/portfolio/`.

**Read `DEPLOY.md`** for the exact steps (create the repo, set Pages to
"GitHub Actions", what the URL will be, and the no-Actions fallback).

```bash
python build_static.py                      # writes dist/
python -m http.server 8000 --directory dist # preview at http://127.0.0.1:8000/
```

The export uses relative URLs only, so the same files work at a domain root and
under a `/portfolio/` path. On Pages the contact form opens the visitor's email
app instead of posting to a server; everything else (globe, scenarios, deep
links) works exactly as it does locally.

## Run it on Windows

1. Install Python 3.9 or newer from <https://www.python.org/downloads/windows/>
   and tick **Add python.exe to PATH** in the installer.
2. Double-click **`run.bat`**.

The first run creates `.venv`, installs Flask, starts the server and opens
<http://127.0.0.1:5000> in your browser. Later runs skip the install and start
in a second or two. Close the console window to stop the site.

Manual equivalent, if you prefer a terminal:

```bat
cd path\to\portfolio3d
py -3 -m venv .venv
.venv\Scripts\activate
python -m pip install -r requirements.txt
python app.py
```

## Run it on macOS / Linux

```bash
cd portfolio3d
./run.sh
```

Or by hand:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python app.py
```

Then open <http://127.0.0.1:5000>. Set `PORT` to use another port:
`PORT=8000 python app.py`.

## What the pages do

| URL | What it is |
| --- | --- |
| `/` | Home: hero, architecture diagram, about, services, projects, skills, education, contact |
| `/project/<slug>` | One project: `hybrid`, `web`, `retail`. Its scene, the copy, and every node written out as text |
| `/api/scenes` | Every scene graph plus the icon set (what the browser loads) |
| `/api/scene/<slug>` | One scene graph |
| `/api/projects` | Project cards as JSON |
| `/api/profile` | All page copy as JSON |
| `POST /api/contact` | Contact form endpoint, writes to `instance/contact.sqlite3` |
| `/healthz` | `{"status": "ok", ...}` for uptime checks |

### The 3D scenes

Every project is a globe. The nodes sit on the surface of a sphere, the edges
are arcs along it, the zones are caps and bands wrapped over it, and the camera
orbits the whole thing in any direction.

Click any node in the home-page diagram, or any project card, and that project
opens as a full-page globe:

- drag to orbit freely: a full turn horizontally, and tilt up and down
- scroll or pinch to zoom, which dollies the camera toward the surface
- the buttons bottom right zoom in, out, and fit (fit pulls back until the
  whole globe is in frame)
- click a node to expand it: the globe turns to face it, the rest dims, its
  edges light up, and a panel shows what it is, what it does and what it
  connects to
- the buttons in that panel jump to a neighbouring node
- the legend top-left isolates one flow at a time
- `Esc` closes the node, then the scene; the `×` button closes the scene
- keyboard: arrows orbit, `+` / `-` zoom, `Tab` reaches every front-facing node,
  `Enter` opens it
- the list button (top right) opens a plain text list of every node, including
  the ones on the far side, which is also the fallback if the pointer is not
  cooperating
- deep links: `/#project-hybrid`, `/#project-web/ec2`, `/project/retail`

Chips are screen-aligned billboards: they stay readable as the globe turns and
fade out as they go round the back, where they stop taking clicks until you
orbit them forward again. On a phone the globe opens small enough to see the
sphere and big enough to read the labels; drag to bring any node forward.

### Scenarios

Each project also ships a set of scenarios: a guided run through the
architecture, not an animation. Press one and it plays:

- packets travel only the flows that matter for that moment, coloured by flow,
  and they bunch up: a burst of traffic streams along the active edge while the
  step runs
- a packet that the step blocks visibly stops at the node that stops it and
  dies there in a small ring, instead of sliding through
- everything not involved in the moment dims hard (about a fifth opacity) so
  the active path is the only bright thing on the globe
- the nodes in the moment scale up and glow, and each carries a small badge
  (`!` warning, `×` block or failure, `+` scale-out, `•` hot spot) so the state
  reads without reading the caption
- the globe turns to face whichever node the moment is about
- a caption strip narrates what is happening, with a progress bar
- a HUD in that strip tracks the run: requests served, percentage blocked, p95
  latency, instance count and monthly cost, all starting from the live baseline
  and moving as the steps land
- a tick per step runs along the bottom of the strip, the current one lit

### The on-call challenge

Each project also ships a short quiz, and it is played on the globe. Press
**On-call challenge** and the overlay gives you a realistic incident ("p95 is
2.1s and 12% of requests return 5xx"). You answer by clicking the node you would
check first. The globe answers back: the node you picked gets a verdict ring, a
badge and a wash of green, amber or red, everything else dims, and a panel says
right, partly right or wrong and explains what the evidence actually points at.
Next takes you to the next incident, and the score runs at the top ("2 of 4").
At the end it lists the ones you missed and offers a restart; closing the scene
or pressing the button again clears the run completely.

The globe pulls back so every node is on screen before the first incident, and
the node list (top right) works as the keyboard and fallback path: picking a node
there answers the same question.

The challenge also runs straight on the project page, without opening the
full-screen scene. Every project page carries the same button row under its
heading: the scenarios, the challenge and the deploy run. On-call challenge
opens the question in place and clicking a node in the inline globe answers it;
the scenarios and the deploy run open the full-screen scene already playing, so
nothing needs a second press.

### The deploy run

Press **Deploy to production** and a commit travels the pipeline: commit, test,
build, the manual gate, then deploy. The tick row becomes a pipeline with the
five stages named, and a gold dot moves along it as each stage lands. The globe
changes with it: the caption narrates each stage, the HUD counts the requests and
the cost, and at the deploy stage a new instance appears on the globe, goes
green, and takes traffic while the packets split across both paths. The run then
settles into the new steady state, with the new instance still up and the HUD
showing the new cost, until you press the button again or close the scene.

Press the same button again, or close the scene, and everything returns to the
neutral state. A scenario also stops on its own at the end of its timeline.

What each project shows:

| Project | Scenarios |
| --- | --- |
| Hybrid network | Normal traffic · Credential attack at the edge · Branch bulk transfer · Tunnel down |
| Secure web platform | Normal request · Someone opens SSH to the world · Traffic spike · One AZ fails |
| RetailEdge migration | Normal traffic · Black Friday · Card-testing attack · Cutover |
| Architecture (home) | Normal request flow |

## Editing the content

Everything the page says lives in `data/`. The app re-reads the files when they
change, so you can edit and refresh the browser without restarting.

- **Copy** — `data/profile.json`. Paragraphs are written as *runs*: a plain
  string is text, `{"b": "..."}` is bold, `{"n": 190, "suffix": "+"}` is a
  number that counts up when it scrolls into view.
- **Projects** — `data/projects.json`: `title`, `sub`, `kicker`, `chips`,
  `links`, `description`, and which `scene` / `mini` hologram it uses.
- **Scenes** — `data/scenes.json`:
  - `nodes`: `{id, t: name, s: subtitle, c: colour, g: icon, x, y, z, detail}`
  - `edges`: `{a: nodeId, b: nodeId, f: flowId, dash: true?, curve: 0.3?}`
  - `zones`: `{x, y, w, h, z, l: label}` — the slabs on the floor
  - `flows`: `{id, label, c: colour, speed, path: [nodeId, nodeId, ...]}`
  - `icons`: the SVG path bodies used by `g`

  Coordinates are in a 1240 × 800-ish space with `z` as depth. The viewer maps
  that plane onto the sphere: the centre of the plane becomes the pole facing
  the camera, the outer corners wrap to the equator, and `z` pushes a node
  slightly off the surface. `layout.spread` (default 0.96) controls how far
  round the globe the plane wraps.
- **Scenarios** — also in `data/scenes.json`, one array per scene:

  ```json
  "scenarios": [
    {
      "id": "attack",
      "label": "Credential attack at the edge",
      "summary": "A scanner tries the public name, then Client VPN",
      "duration": 10400,
      "steps": [
        { "t": 0, "say": "A scanner finds the public name.",
          "nodes": { "r53": { "state": "warn" } }, "flows": ["edge"] },
        { "t": 2200, "say": "WAF matches the pattern and blocks the range.",
          "nodes": { "waf": { "state": "block" } }, "flows": ["edge"] }
      ]
    }
  ]
  ```

  `t` is milliseconds from the press, `say` is the caption, `nodes` sets node
  states (`warn`, `crit`, `block`, `scale`, `hot`, `fail`, `ok`), `flows` limits
  the animated flows (omit it to leave them all running), and `focus` turns the
  globe to a node (it is filled in per step; leave it out and the camera stays
  put). Two more keys are optional:

  - `blockAt` — a node id. Packets on the active flows stop at that node and
    die there for as long as the step runs, which is how a blocked attack looks
    like a block rather than traffic passing through.
  - `hud` — `{ "rps": 900, "blocked": 12, "p95": 180, "instances": 3,
    "cost": 460 }`. The step's targets for the strip: `rps` is requests per
    second the HUD counts up from, `blocked` is a percentage, `p95` is
    milliseconds, `instances` a count and `cost` is dollars per month. The HUD
    eases towards each step's numbers and snaps back to the baseline when the
    scenario stops. Leave it out and the HUD holds its previous values.

  `duration` is optional: without it the scenario ends 2.8s after the last
  step. A new scenario is one entry here plus one button, with no code change.
- **Challenges** — a `challenges` array on the scene, one entry per incident:

  ```json
  "challenges": [
    {
      "id": "rds-pool",
      "q": "p95 jumps to 2.1s and 12% of requests return 5xx. The app server's CPU sits at 20%.",
      "answer": ["rds"],
      "partial": ["ec2"],
      "why": "RDS is the bottleneck: every app thread is parked waiting for a connection...",
      "whyPart": "The 5xx come from the app server, but its CPU is idle...",
      "whyWrong": "Nothing on that node explains a 2.1s wait with idle CPU...",
      "missed": "saturated RDS connection pool"
    }
  ]
  ```

  `answer` and `partial` are node ids (arrays, so two instances can both be
  right), `why`, `whyPart` and `whyWrong` are the explanations for each verdict,
  and `missed` is the short name used in the end-of-run list. The button appears
  by itself when the array is there; `challengeLabel` on the scene renames it.
- **Deploy** — a `deploy` object on the scene:

  ```json
  "deploy": {
    "label": "Deploy to production",
    "stages": ["commit", "test", "build", "gate", "deploy"],
    "duration": 15500,
    "hold": true,
    "steps": [
      { "t": 0, "stage": "commit", "say": "Push to main: three commits, 412 tests queued.",
        "hud": { "rps": 300, "blocked": 0, "p95": 110, "instances": 1, "cost": 380 } },
      { "t": 9600, "stage": "deploy", "say": "The new instance joins the target group...",
        "nodes": { "ec2": { "state": "ok" }, "ec2b": { "state": "scale" } },
        "reveal": ["ec2b"], "flows": ["req", "req2"],
        "hud": { "rps": 300, "blocked": 0, "p95": 100, "instances": 2, "cost": 410 } }
    ]
  }
  ```

  Steps are the same shape as scenario steps, plus `stage` (which pipeline stage
  the step belongs to, matched against `stages`) and `reveal` (node ids to bring
  online). `hold: true` means the run settles into its last step instead of
  ending. The nodes it reveals are declared in `nodes` with `"hidden": true`,
  their flows with `"hidden": true`, so nothing about them shows until the
  deploy brings them up and a reset puts them away again.

### Add a fourth project

1. Copy a project block in `data/projects.json`, give it a new `slug`, point it
   at a new scene key and a mini scene.
2. Add that scene (and a `mini<Name>` variant) to `data/scenes.json`.
3. Add the slug to `order` in `projects.json`. The home page, `/project/<slug>`
   and the API pick it up with no code change.

## Contact messages

The form posts JSON to `/api/contact`. Messages are appended to
`instance/contact.sqlite3`, table `messages` (`name`, `email`, `message`,
`created_at`, `remote_addr`, `user_agent`). Read them with:

```bash
python -c "import sqlite3;print(sqlite3.connect('instance/contact.sqlite3').execute('select * from messages order by id desc').fetchall())"
```

The endpoint validates the fields, caps a message at 5000 characters and
rate-limits one address to 6 messages per 10 minutes. `instance/` is in
`.gitignore`, so messages never end up in the repo.

## Notes

- No CDN, no build step, no npm. Styling is one plain CSS file.
- Google Fonts (Fraunces, Work Sans) load when there is internet; without it the
  page falls back to Georgia / system sans and still looks right.
- For a public deployment put it behind a real WSGI server, for example
  `pip install waitress` then `waitress-serve --port=8000 app:app`.

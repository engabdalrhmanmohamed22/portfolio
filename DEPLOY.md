# Put the portfolio online (GitHub Pages)

The goal: a link you can send to anyone, for example

```
https://engabdalrhmanmohamed22.github.io/portfolio/
```

It is free, it does not sleep, and it stays up until you change it.

The Flask app is still the thing you run on your own machine. For the public
link, `build_static.py` turns the same pages into plain files in `dist/`, and
GitHub builds and publishes them for you every time you push.

---

## What is in this folder that makes that work

| File | What it does |
| --- | --- |
| `build_static.py` | Renders the pages into `dist/` with no server needed |
| `.github/workflows/pages.yml` | On every push to `main`: runs the export and publishes `dist/` |
| `DEPLOY.md` | This file |

---

## Step 1 — Put the project on GitHub

You already have an account: `engabdalrhmanmohamed22`.

### Option A: upload through the browser (no command line)

1. Go to <https://github.com/new>.
2. **Repository name:** `portfolio`. **Visibility:** Public (Pages is free only
   on public repositories). Click **Create repository**.
3. On the empty repository page click **uploading an existing file**.
4. Open the `portfolio3d` folder on your computer and drag **everything inside
   it** into the browser window: `app.py`, `build_static.py`, `requirements.txt`,
   `run.bat`, `run.sh`, `README.md`, `DEPLOY.md`, and the folders `data`,
   `templates`, `static`, `.github`.
   Drag the `.github` folder too, otherwise the automatic deploy will not run.
5. Click **Commit changes**.

> The browser keeps folder structure when you drag folders, so `data/`,
> `templates/`, `static/` and `.github/workflows/` arrive intact. If a folder
> refuses to upload, use Option B.

### Option B: from a terminal

```bash
cd path/to/portfolio3d
git init
git add .
git commit -m "Portfolio: Flask app plus static export"
git branch -M main
git remote add origin https://github.com/engabdalrhmanmohamed22/portfolio.git
git push -u origin main
```

### If you want to reuse your existing `portfolio` repository

That repository currently serves the old single `index.html`. You can keep it:
delete the old `index.html` (and any old `index-*.html`), upload this project
instead, and follow Step 2. Once Pages is set to **GitHub Actions**, the old
file is no longer what gets served — `dist/` is.

---

## Step 2 — Tell Pages to use the workflow

1. In the repository, open **Settings** (top bar).
2. In the left sidebar click **Pages**.
3. Under **Build and deployment → Source**, choose **GitHub Actions**
   (not "Deploy from a branch").
4. That is it. The next push builds and publishes automatically.

---

## Step 3 — Run it the first time

1. Open the **Actions** tab.
2. You should see **Deploy portfolio to GitHub Pages**. If it is already
   running, wait for both jobs (`build`, then `deploy`) to turn green.
3. If nothing is running, click the workflow on the left, then
   **Run workflow → Run workflow** on the right.
4. When it finishes, the `deploy` job shows the URL. It is also in
   **Settings → Pages** at the top.

Your link:

```
https://engabdalrhmanmohamed22.github.io/portfolio/
```

Every project page works too:

```
https://engabdalrhmanmohamed22.github.io/portfolio/project/hybrid/
https://engabdalrhmanmohamed22.github.io/portfolio/project/web/
https://engabdalrhmanmohamed22.github.io/portfolio/project/retail/
```

Direct links into a scene:

```
.../portfolio/#project-hybrid
.../portfolio/project/web/#node-rds
```

---

## Updating the site later

Change the content in `data/profile.json`, `data/projects.json` or
`data/scenes.json` (or the templates), then commit and push. The Action rebuilds
and republishes in about a minute. Nothing else to do.

To check the result before pushing, build and look at it locally:

```bash
python build_static.py
python -m http.server 8000 --directory dist
# open http://127.0.0.1:8000/
```

---

## Fallback: publish without GitHub Actions

If you would rather not use the workflow:

1. Run `python build_static.py` on your machine.
2. Open the `dist` folder. Copy **everything inside it** (not the folder
   itself) into the repository root, and commit.
3. In **Settings → Pages → Source**, choose **Deploy from a branch**, branch
   `main`, folder `/ (root)`.
4. The site appears at the same URL after a minute.

The `.nojekyll` file inside `dist/` matters: without it GitHub runs Jekyll and
can skip files. Keep it.

If you prefer the files in a subfolder, put them in `docs/` instead and choose
`/docs` as the folder in step 3.

---

## What works and what does not on Pages

Works exactly as it does locally:

- every page, the globe, orbiting, zooming, node clicks and the detail sheet
- all thirteen scenarios, with captions and node states
- deep links, the "every node" list, the keyboard paths
- the whole design, the fonts (loaded from Google Fonts), the images

Different on Pages, because there is no Python server behind it:

- **The contact form opens the visitor's email app** with the message already
  written, addressed to `eng.abdalrhman.mohamed@gmail.com`. It cannot deliver
  silently, and there is no server-side validation or rate limit.
  If you later want a real inbox, point the form at a service such as
  Formspree or Netlify Forms — one `fetch` call in `static/js/app.js`.
- `/api/...` and `/healthz` do not exist. The scene data is embedded in each
  page instead (and also written to `dist/api/*.json` for anyone who wants it).
- There is no SQLite database, so messages are not stored anywhere.

---

## If something goes wrong

| What you see | What to do |
| --- | --- |
| 404 at the link | **Settings → Pages → Source** is not set to **GitHub Actions**, or the workflow has not run yet |
| Page loads but unstyled | Only some files were uploaded. `static/` must be in the repository |
| Workflow fails on `pip install` | `requirements.txt` was not uploaded |
| Workflow fails on `build_static.py` | The `data/` folder is missing or a JSON file has a syntax error — the error message names the file and line |
| Actions tab is empty | **Settings → Actions → General → Allow all actions** |
| "Pages is not enabled" | Do Step 2 first, then re-run the workflow |
| Private repository | Pages on a private repo needs a paid plan; make the repo public |

#!/usr/bin/env bash
# macOS / Linux launcher: same job as run.bat
set -e
cd "$(dirname "$0")"
if [ ! -d .venv ]; then
  python3 -m venv .venv
fi
. .venv/bin/activate
pip install --upgrade pip --quiet
pip install -r requirements.txt --quiet
echo "Starting on http://127.0.0.1:5000  (Ctrl+C to stop)"
python app.py

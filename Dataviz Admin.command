#!/bin/bash
#
# Double-click this file in Finder to start the admin tool.
#
# It starts the local Flask app and opens http://localhost:5001 in your
# browser.  Leave the Terminal window it opens alone while you work —
# closing that window stops the admin tool.
#
# If you'd rather it was always running without launching anything, use
# "Start Admin at Login.command" instead.

set -u

PORT=5001
URL="http://localhost:$PORT"

# Finder runs this from the user's home directory, so move to the folder
# the script itself lives in
cd "$(dirname "$0")" || exit 1

echo "Possible Dataviz Library — Admin"
echo "================================"
echo

# ── Already running? Just open the tab ──
# (True if the login item is installed, or a window is open elsewhere.)
if curl -s -o /dev/null --max-time 2 "$URL"; then
  echo "The admin tool is already running — opening it now."
  open "$URL"
  sleep 1
  exit 0
fi

# ── Python: the project's own virtualenv, set up on first run ──
. admin/python_env.sh
if ! ensure_python; then
  echo
  read -r -p "Press Return to close this window."
  exit 1
fi

# ── Warn about missing .env rather than failing later on upload ──
if [ ! -f ".env" ]; then
  echo "Warning: no .env file found — image uploads to R2 will fail."
  echo "See the README for the keys it needs."
  echo
fi

echo "Starting the admin tool…"
echo "Your browser will open at $URL"
echo
echo "*** Keep this window open while you work. Close it to stop. ***"
echo

# DATAVIZ_OPEN_BROWSER makes admin.py open the tab once the port is bound
export DATAVIZ_OPEN_BROWSER=1
exec "$PYTHON" admin/admin.py

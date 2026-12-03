# Sourced by the Finder launchers, from the project root.
#
# ensure_python sets PYTHON to the absolute path of the project's own
# virtualenv Python, creating the virtualenv and installing requirements.txt
# into it as needed.  Homebrew's Python refuses `pip install` outright
# (PEP 668), and a Homebrew upgrade leaves packages behind with the old
# version, so the admin tool never runs on whatever python3 happens to be.
# On failure it prints what to do and returns 1.

ensure_python() {
  local venv="venv"
  [ -d ".venv" ] && [ ! -d "venv" ] && venv=".venv"

  # A virtualenv points at the Python that created it.  Once Homebrew has
  # removed that version the virtualenv can't start, and has to be rebuilt.
  if [ -d "$venv" ] && ! "$venv/bin/python" -c "" >/dev/null 2>&1; then
    echo "The admin tool's Python setup stopped working (Python was probably"
    echo "upgraded). Rebuilding it…"
    echo
    rm -rf "$venv"
  fi

  if [ ! -d "$venv" ]; then
    local base
    base="$(command -v python3 || true)"
    if [ -z "$base" ]; then
      echo "Couldn't find Python 3 on this Mac."
      echo "Install it with:  brew install python"
      return 1
    fi
    echo "Setting up Python for the admin tool (one-off)…"
    if ! "$base" -m venv "$venv"; then
      echo
      echo "That didn't work. Try:  $base -m venv $venv"
      return 1
    fi
  fi

  PYTHON="$(pwd)/$venv/bin/python"

  if ! "$PYTHON" -c "import flask, boto3, dotenv, requests, pytesseract, PIL" >/dev/null 2>&1; then
    echo "Installing the Python packages the admin tool needs (one-off)…"
    echo
    if ! "$PYTHON" -m pip install -r requirements.txt; then
      echo
      echo "That didn't work. Try:  $PYTHON -m pip install -r requirements.txt"
      return 1
    fi
    echo
  fi
}

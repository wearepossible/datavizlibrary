# CLAUDE.md

## Project Overview

A climate data visualisation archive (~437 records, ~1.6GB of image attachments) migrated from Airtable to a zero-cost static site with client-side filtering. The migration is complete and the site is live on Netlify.

## Architecture

- **Static site**: Vanilla HTML/CSS/JS single-page app with client-side search and filtering — no build step, no framework
- **Data**: `site/data.json` — a single JSON file containing all record metadata (headline, campaign, tags, image URLs, etc.)
- **Image hosting**: Cloudflare R2 (free tier, EU jurisdiction, 10GB storage, zero egress fees)
- **Site hosting**: Netlify (free tier, auto-deploys from Git on push)
- **Admin tool**: Local Flask app (`admin/admin.py`) for adding/editing/deleting records and uploading images to R2
- **Backup**: Google Drive (org already pays for this)

## Current State

All four phases of the migration are complete:

### Phase 1: Export from Airtable — DONE
- Exported 437 records, 430 PNGs, 416 SVGs (~1.4GB)
- Text extracted from images via SVG XML parsing + Tesseract OCR (418/437 records)
- 16 records have no images in Airtable; hidden from default grid via `has_images` flag
- **Note**: Campaign field is a linked record (list type) in Airtable, not a string — the export script normalises it to a comma-joined string

### Phase 2: Upload images to Cloudflare R2 — DONE
- Bucket: `possible-dataviz-library` (EU jurisdiction)
- Public URL: `https://pub-083eded00aa04ff4b10dea5e1868aa1a.r2.dev`
- 846 files uploaded (430 PNGs + 416 SVGs)
- **Note**: EU jurisdiction requires `.eu.` in the S3-compatible endpoint URL

### Phase 3: Build the static browsing interface — DONE
- Vanilla HTML/CSS/JS, no build step
- Client-side search with relevancy scoring (exact phrase match boosting, field-weighted term matching)
- Full-text search across chart content via OCR/SVG-extracted `image_text` field
- Possible brand: `#321D49` (deep purple), `#BF0978` (magenta), Poppins font
- No rounded corners (deliberate design choice)
- Responsive: search wraps to second line on mobile
- Lightbox with PNG/SVG download and metadata
- Client-side password gate (SHA-256 hash, sessionStorage)
- Sort control: random (default), newest first, oldest first — sorts on
  `last_updated` and applies to search results as well as the default grid;
  the choice is remembered in localStorage (`dvl_sort`)
- Records sharing a date are ordered by when they were added (position in
  data.json, where the admin tool inserts new records at the top), in the same
  direction as the sort. Ties used to keep the page load's random shuffle, so a
  batch — usually all dated the same day — came out in a different order on
  every refresh
- Each card shows its last updated date bottom right ("3 Dec 2026", as in the
  admin list; formatted from the string, not via `Date`, to avoid a timezone
  shifting the day). It wraps to its own line when the tags leave no room
- `index.html` loads `app.js?v=N`: bump N when app.js changes, or browsers
  (local preview included) keep running the old copy

### Phase 3b: Build admin tool — DONE
- Local Flask app at `http://localhost:5001`
- Add/edit/delete records with image upload to R2
- Autocomplete for tags and cities from existing records; Up/Down move through
  suggestions, Enter takes the highlighted one (and only then — with nothing
  highlighted Enter still submits), Escape closes them
- Multi-select campaign checkboxes with a combined filter/add box — the list is
  built from campaigns already in use, so typing a new name and pressing Enter
  (or clicking Add) is the only way to introduce one. Enter is intercepted
  there: as a plain text input inside the form it used to submit the record,
  which is what happened to anyone who typed a new campaign name and hit Enter.
  Ticked campaigns move to the top of the list (live, as they're ticked), and
  the filter box stays pinned while the list scrolls
- Last Updated has a "today" link (`data-today` buttons, handled in admin.js)
- Cmd/Ctrl+Enter saves the add/edit form (clicks the button, so an empty
  headline is still refused)
- Records list has the same date sort as the public site, but defaults to
  data.json order ("Recently added") rather than random; remembered in
  localStorage (`dvl_admin_sort`). Each row shows its last updated date top right
- One-click deploy: reads the text out of any chart still missing it, then
  commits, pulls anything new from GitHub, and pushes to trigger a Netlify
  rebuild. An icon on the button shows what a deploy would do (Phase 3f)

### Phase 3d: Finder launchers — DONE
- The admin tool is macOS-local, and opening a terminal to start it was the main
  friction in day-to-day use
- `Dataviz Admin.command` — double-clickable: sets up Python, starts the
  server, opens the browser. Detects an already-running instance and just opens
  the tab instead of failing on a bound port
- Both launchers source `admin/python_env.sh`, which always runs the tool from
  the project's own `venv/` (or an existing `.venv/`): created with `python3` on
  first run, requirements installed into it, rebuilt if its base Python has
  gone. They used to fall back to bare `python3`, and that broke when Homebrew
  moved to Python 3.15 (2026-11): Homebrew's Python refuses `pip install`
  (PEP 668), and the packages stayed behind with the old version. The
  LaunchAgent can't repair a broken venv itself; double-clicking either
  launcher does. `venv/` is gitignored by the `.gitignore` Python writes inside it
- `Start Admin at Login.command` — double-clickable toggle that installs/removes
  a LaunchAgent (`org.wearepossible.datavizadmin`) so the tool runs from login
  and `localhost:5001` is a bookmark. Logs to `~/Library/Logs/datavizadmin.log`;
  sets PATH explicitly so Tesseract is found in the minimal LaunchAgent env
- `admin.py` reads two env vars: `DATAVIZ_OPEN_BROWSER=1` (open a tab on start)
  and `DATAVIZ_DEBUG=1` (reloader + debugger)
- **Debug mode is now off by default** — it used to be `debug=True`. With the
  login item the server can be up all day, and leaving the Werkzeug debugger
  exposed on it isn't worth it. Use `DATAVIZ_DEBUG=1` when working on admin.py

### Phase 3c: Batch upload — DONE
- Drop many PNGs/SVGs (or folders) at `/batch`, answer questions about each in turn
- Files are grouped into records by filename stem, ignoring case, separators and
  punctuation — `chart.png` + `chart.svg` become one record, unpaired files become
  records of their own
- Exact-name grouping misses the common case of a PNG exported with a suffix its
  SVG doesn't have (`chart.svg` + `chart@2x.png`), so leftovers are then paired by
  containment: one stem inside the other. Guarded against merging genuinely
  different charts — the shorter stem must be ≥ 6 characters, the leftover ≤ 8
  (so `ev-sales` doesn't swallow `ev-sales-by-country`), complete pairs are never
  touched, and an ambiguous tie is left alone. Pairs found this way are flagged in
  the form so a wrong match is visible rather than silent
- Grouping is per folder: the page sends each file's path within the drop
  (a `paths` form field alongside `files`, from `entry.fullPath` /
  `webkitRelativePath`). It used to send bare filenames, so a drop of several
  carousels — each with its own `00_Cover.png` — became one item holding every
  carousel's cover (staged as `00_Cover-2.png`, `-3`, …). Suffix pairing stays
  within a folder too. The one cross-folder pairing is for exports that split
  formats into `png/` and `svg/` folders: an exact name that is unique on both
  sides, flagged in the form (`paired_across_folders`). Items are ordered folder
  by folder, and the folder is shown before the filename
- Dropped files are staged in `data/batches/<batch_id>/` (gitignored) with a
  `batch.json` holding the grouping and progress; state is on disk, not in memory,
  so a closed tab or Flask reload doesn't lose a half-finished batch
- Per item: image preview, headline pre-filled from the filename, all other
  fields optional, and a Skip button
- Campaign and status carry over to the next item; tags/cities/data source/data
  link/published link/date get "prev" buttons instead (deliberate — those vary
  per chart); hovering one shows the value it would copy. "prev all" (right of
  the headline label) copies every field but the headline in one click. "prev"
  on tags/cities leaves a trailing ", " so the autocomplete doesn't open
- Going back to an item already saved shows its record's values, and saving
  it again updates that record in place (no new upload, same id); Skip leaves
  it saved. It used to show a near-blank form whose Save added a second,
  blank record and replaced the "prev" values with its empty fields
- Unsaved typing is kept in localStorage (`dvl_batch_draft:<batch>:<index>`)
  once a field is actually edited, restored with a "Discard it" note, and
  cleared on save/skip — so moving between items doesn't lose a half-filled
  form. Not saved for items merely viewed, or it would freeze the
  carried-over campaign/status as they were then
- Cmd/Ctrl+Enter saves an item and moves on; on the finished-batch page it
  presses Deploy, which still asks before pushing. Held-key repeats are
  ignored there, so holding Cmd+Enter through the last item can't deploy
- Likely duplicates are flagged (filename match, or filename slug matching a
  record id) but never auto-skipped
- **No text extraction in the batch flow** — it was tried (a "Text found in the
  chart" panel, extracted async and cached in `batch.json`) and removed: OCR costs
  seconds per image, which is the entire time budget of working through a batch,
  and the wait was felt on every item. Records are saved with an empty
  `image_text`, which the deploy step fills in (see Phase 3e)
- Abandoned staging folders are pruned after 7 days

### Phase 3e: Text extraction at deploy time — DONE
- Extraction used to run while someone was waiting on a form — on every batch
  item, and again on each add/edit save. OCR costs seconds per image, and that
  is felt as the tool being slow
- It now runs once per deploy, in bulk, at the point where you're already
  waiting for the site to rebuild. Deploy = read any missing chart text, then
  commit + push
- Images are fetched back from their public R2 URLs rather than kept locally, so
  a batch whose staging folder has been cleared is still covered
- SVGs are downloaded first: a chart whose SVG carries `<text>` elements is read
  from the XML in milliseconds and its (multi-megabyte) PNG is never fetched.
  Only charts without SVG text cost an OCR pass
- `text_extracted: true` marks a record the pass has read, so a chart that
  genuinely has no words isn't downloaded and OCR'd again on every deploy. A
  record left unread (no OCR on this machine, image missing from R2) stays
  unmarked and is retried next time
- Runs in a background thread with a progress page polling `/deploy/status`;
  a long pass doesn't hold a request open, and the summary says how many charts
  were read, how many had text, and what stopped the rest
- Replacing a record's image on the edit form clears its `image_text`, so the
  next deploy re-reads the new chart
- A deploy with nothing staged now reports "nothing to deploy" rather than
  looking like a git failure

### Phase 3f: Sync status and pull-before-push — DONE
- Both Deploy buttons (records list, finished batch) carry an icon for how
  this Mac's copy compares with GitHub: ✓ up to date, ↑ changes to publish,
  ↓ updates to pull, ⇅ both, ⚠ a conflict (both sides changed the same lines),
  ⊘ GitHub unreachable. The button's tooltip says it in words, with the counts.
  (It was first built as a separate status label beside the button; an icon on
  the button was enough)
- `GET /sync/status` returns it as JSON. GitHub is fetched at most once a
  minute (`FETCH_INTERVAL`); the local side is re-read every time. The page
  polls every 2 minutes, when the tab comes back into view, and when the
  pointer moves onto the button
- "Changes to publish" means commits not on GitHub or an uncommitted
  `site/data.json` — other uncommitted files (code in progress) don't count
- A conflict is predicted without touching anything: `git stash create`
  snapshots the working tree as a commit, and `git merge-tree --write-tree`
  trial-merges it with `@{u}` (exit code 1 = conflict). Needs git ≥ 2.38
- Deploy now commits only `site/data.json` (anything else staged stays out),
  fetches, `git pull --rebase --autostash` if behind, then pushes. It used to
  push blindly, which failed whenever GitHub had a commit this Mac didn't
- On a conflict the rebase is aborted and nothing is pushed: the records stay
  in a commit on this Mac and the clash is left to sort out by hand. Offline,
  the commit is kept and goes with the next deploy
- Git runs with `GIT_TERMINAL_PROMPT=0` (no hanging on a password prompt under
  the login item) and `GIT_OPTIONAL_LOCKS=0` (status checks never take the
  index lock from git run by hand). `_git_lock` keeps a status check from
  running while a deploy is using git; the endpoint answers `busy` instead

### Phase 4: Netlify deployment — DONE
- Git repo with site files + JSON data (images on R2, not in repo)
- Netlify auto-deploys on push to main

## Tech Stack

- **Migration scripts**: Python (requests, python-dotenv, pytesseract, Pillow, cairosvg, boto3)
- **Static site**: Vanilla HTML/CSS/JS (no build step — keeps it simple and long-lived)
- **Admin tool**: Python Flask (local only, no login; refuses cross-site requests)
- **Image hosting**: Cloudflare R2 via S3-compatible API (boto3)
- **Deployment**: Netlify (auto-deploy on push)

## Key Constraints

- Total cost must be strictly zero (this is a charity — no "almost free" services)
- Prefer established, long-lived services over startups
- The archive is low-traffic but must be reliable for years
- One sole maintainer — keep tooling simple
- Image filenames are clean slugs from campaign + headline (e.g. `carfreecities-co2-emissions-by-country-2024.png`)
- Slug collisions are resolved by appending numeric suffixes (-2, -3, ...)
- The browsing experience should feel instant (client-side filtering of ~400 records works fine)

## Data Flow

```
Airtable → export_airtable.py → data/export.json + data/images/
                                        ↓
                              extract_text.py (adds image_text)
                                        ↓
                              upload_to_r2.py → Cloudflare R2
                                        ↓
                              update_urls.py → site/data.json
                                        ↓
                              Netlify serves site/ directory
```

For ongoing use, the admin tool handles the full loop:
```
Admin form → upload image to R2 → save to site/data.json
                                        ↓
              Deploy → read text from any chart missing it → git push → Netlify rebuilds
```

## Environment Variables

Create a `.env` file in the project root (gitignored):

- `AIRTABLE_API_KEY` — Airtable personal access token (only for re-export)
- `AIRTABLE_BASE_ID` — ID of the Airtable base (only for re-export)
- `AIRTABLE_TABLE_NAME` — Name of the table to export (only for re-export)
- `R2_ACCOUNT_ID` — Cloudflare account ID
- `R2_ACCESS_KEY_ID` — R2 API access key
- `R2_SECRET_ACCESS_KEY` — R2 API secret key
- `R2_BUCKET_NAME` — R2 bucket name (`possible-dataviz-library`)

## File Structure

```
project/
├── CLAUDE.md               # This file — project context for AI assistants
├── README.md               # Human-readable project documentation
├── .env                    # API keys (gitignored)
├── .gitignore              # Ignores .env, data/images/, __pycache__/
├── requirements.txt        # Python deps: requests, python-dotenv, pytesseract, Pillow, cairosvg, boto3, flask
├── Dataviz Admin.command   # Finder launcher: starts admin.py + opens the browser
├── Start Admin at Login.command  # Installs/removes a LaunchAgent for the admin tool
├── Possible_Logo_White.png # Source logo file
├── scripts/
│   ├── export_airtable.py  # Phase 1: fetch records from Airtable + download images
│   ├── text_utils.py       # Shared text extraction (SVG XML parsing + Tesseract OCR)
│   ├── extract_text.py     # Batch text extraction — adds image_text to export.json
│   ├── upload_to_r2.py     # Phase 2: upload images to Cloudflare R2 (idempotent)
│   └── update_urls.py      # Phase 2b: generate site/data.json with public R2 URLs
├── admin/
│   ├── admin.py            # Local Flask admin tool (add/edit/delete/batch/deploy)
│   ├── python_env.sh       # Launchers' shared Python setup (creates/repairs venv/)
│   ├── static/
│   │   ├── admin.css       # Admin interface styles
│   │   ├── admin.js        # Shared form JS (autocomplete + campaign filter)
│   │   └── logo.png        # Logo for admin header
│   └── templates/
│       ├── base.html       # Shared layout (header + flash messages)
│       ├── list.html       # Record list with live search + deploy button
│       ├── form.html       # Add/edit form with autocomplete + image upload
│       ├── batch.html      # Batch upload drop zone + unfinished batches
│       ├── batch_item.html # One dropped item: preview + questions + skip
│       ├── batch_done.html # Batch summary + deploy button
│       └── deploy.html     # Deploy progress: text extraction, then push
├── site/
│   ├── index.html          # Main browsing interface (password-gated)
│   ├── style.css           # Public site styles (Possible brand)
│   ├── app.js              # Client-side search, grid rendering, lightbox
│   ├── logo.png            # White Possible logo on transparent
│   ├── serve.py            # Simple local dev server (port 8080)
│   └── data.json           # All record metadata with R2 image URLs (committed)
└── data/
    ├── export.json          # Raw Airtable export (intermediate, not committed)
    └── images/              # Downloaded images (intermediate, not committed)
```

## Search Implementation

The static site uses a lightweight client-side relevancy search:
- All query terms must appear somewhere in the record (AND logic)
- Fields searched: headline, campaign, tags, cities, data source, status, image_text
- Scoring: exact phrase in headline (+20), campaign (+15), tags (+10); per-term bonuses weighted by field importance
- Results sorted by score descending
- No external search library — just ~40 lines of JS, fast enough for ~400 records

## Notes

- Airtable attachment URLs are temporary (expire after a few hours) — the export script downloads them immediately
- SVG files are served with `image/svg+xml` content type from R2 (explicitly set during upload)
- Some records have multiple attachments per field — handled with numeric suffixes
- The password gate on the public site is a SHA-256 client-side check — a lightweight barrier, not a security boundary
- The admin tool is local-only (Flask dev server) — never deployed publicly. It has no login, but it refuses requests addressed to anything other than `localhost:5001` / `127.0.0.1:5001`, and refuses any POST whose `Origin` (or, failing that, `Referer`) isn't one of its own pages. Without that, any website open in the same browser could submit its forms — delete records or press Deploy — while it runs, which with the login item is all day. See `reject_cross_site_requests()` in `admin.py`
- The default grid shuffles records randomly on each page load so the library feels fresh
- The shuffle happens once per page load, so switching the sort control back to
  "Random order" restores that page's order rather than reshuffling
- 8 of 439 records have no `last_updated`; they sort to the end in both date
  directions (unknown date ≠ old)

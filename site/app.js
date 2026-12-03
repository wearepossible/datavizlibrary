// ── Data Viz Library ────────────────────────────────────────────────────
//
// Client-side application for the Possible Dataviz Library.
// Loads all record metadata from data.json, renders a card grid, and
// provides instant search with relevancy ranking.  No build step — just
// vanilla JS served as a static file via Netlify.

// All records loaded from data.json (including those without images)
let allRecords = [];

// Subset shown by default: only records that have images, in the order the
// shuffle produced for this page load (see sortRecords).
let defaultRecords = [];

// Current sort order: "shuffle" (default), "newest" or "oldest".  Remembered
// across visits so the choice sticks.
let sortOrder = localStorage.getItem("dvl_sort") || "shuffle";

// Each record's position in data.json.  The admin tool adds new records at
// the top, so a lower position means added more recently.  The date sorts use
// it to break ties: a whole batch is often dated the same day, and without it
// those records kept the page load's random shuffle — a different order on
// every refresh.
const positionInData = new Map();

// Fields searched when the user types a query.  image_text contains OCR /
// SVG-extracted text from chart images, enabling full-text search across
// axis labels, titles, and annotations.
const SEARCH_FIELDS = [
  "headline",
  "campaign",
  "tags",
  "relevant_cities",
  "data_source",
  "status",
  "image_text",
];

// ── Init ────────────────────────────────────────────────────────────────

async function init() {
  const resp = await fetch("data.json");
  const data = await resp.json();

  allRecords = data;
  data.forEach((record, i) => positionInData.set(record, i));

  // Default grid shows only records with images.  Shuffle once per page
  // load so switching sort back to random doesn't reshuffle underfoot.
  defaultRecords = shuffle(data.filter((r) => r.has_images));

  document.getElementById("sort").value = sortOrder;
  render(sortRecords(defaultRecords));

  // Open lightbox if URL has a record hash (e.g. #travel-time-vs-congestion-rate)
  const hash = location.hash.slice(1);
  if (hash) {
    const record = allRecords.find((r) => r.id === hash);
    if (record) openLightbox(record);
  }

  // Wire up event listeners
  document.getElementById("search").addEventListener("input", onSearch);
  document.getElementById("sort").addEventListener("change", onSort);
  document.addEventListener("keydown", onKeydown);
  document
    .querySelector(".lightbox-backdrop")
    .addEventListener("click", closeLightbox);
  document
    .querySelector(".lightbox-close")
    .addEventListener("click", closeLightbox);
}

// ── Search ──────────────────────────────────────────────────────────────
//
// Lightweight relevancy search: every query term must appear somewhere
// in the record's searchable fields (AND logic).  Results are scored and
// sorted so that headline matches rank highest, followed by campaign and
// tag matches.  Exact phrase matches get a large bonus.

function onSearch() {
  render(sortRecords(currentResults()));
}

/** Records for the current query — the default grid when the box is empty. */
function currentResults() {
  const query = document.getElementById("search").value.trim().toLowerCase();
  return query ? searchRecords(query) : defaultRecords;
}

function searchRecords(query) {
  const terms = query.split(/\s+/);

  return allRecords
    .map((record) => {
      let score = 0;
      const headline = (record.headline || "").toLowerCase();
      const campaign = (record.campaign || "").toLowerCase();
      const tags = (record.tags || []).join(" ").toLowerCase();

      // Concatenate all searchable fields into one string for term matching
      const searchable = SEARCH_FIELDS.map((f) => {
        const val = record[f];
        if (Array.isArray(val)) return val.join(" ").toLowerCase();
        return (val || "").toLowerCase();
      }).join(" ");

      // All terms must appear somewhere (AND logic) — reject early if not
      for (const term of terms) {
        if (!searchable.includes(term)) return { record, score: 0 };
      }

      // Exact phrase match bonuses (highest priority)
      if (headline.includes(query)) score += 20;
      if (campaign.includes(query)) score += 15;
      if (tags.includes(query)) score += 10;

      // Per-term field bonuses — headline matches are worth more than
      // campaign matches, which are worth more than tag matches
      for (const term of terms) {
        if (headline.includes(term)) score += 3;
        if (campaign.includes(term)) score += 2;
        if (tags.includes(term)) score += 2;
        score += 1; // Base point for appearing anywhere
      }

      return { record, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.record);
}

// ── Sorting ─────────────────────────────────────────────────────────────
//
// The sort control applies to whatever is on screen — the default grid and
// search results alike.  "Random order" leaves both as they are: the grid
// keeps the shuffle from page load, and search results keep their relevancy
// ranking.

function onSort(e) {
  sortOrder = e.target.value;
  localStorage.setItem("dvl_sort", sortOrder);
  render(sortRecords(currentResults()));
}

/**
 * Order records by last_updated, newest or oldest first.
 * Dates are ISO (YYYY-MM-DD), so they sort correctly as plain strings.
 * Records with the same date are ordered by when they were added, in the
 * same direction: newest first puts the one added last at the top.
 * Records with no date go last either way (ordered by when they were added) —
 * an undated record isn't old, we just don't know when it's from.
 */
function sortRecords(records) {
  if (sortOrder !== "newest" && sortOrder !== "oldest") return records;

  const direction = sortOrder === "newest" ? -1 : 1;
  const dated = records.filter((r) => r.last_updated);
  const undated = records.filter((r) => !r.last_updated);

  // Lower position = added more recently, so newest first wants it ascending
  const byAdded = (a, b) => -direction * (positionInData.get(a) - positionInData.get(b));

  dated.sort((a, b) => direction * a.last_updated.localeCompare(b.last_updated) || byAdded(a, b));
  undated.sort(byAdded);
  return [...dated, ...undated];
}

// ── Render grid ─────────────────────────────────────────────────────────

/**
 * Render an array of records as cards in the grid.
 * Rebuilds the entire grid innerHTML for simplicity — with ~400 records
 * this is fast enough to feel instant.
 */
function render(records) {
  const grid = document.getElementById("grid");
  const empty = document.getElementById("empty");

  if (records.length === 0) {
    grid.innerHTML = "";
    empty.classList.remove("hidden");
    return;
  }

  empty.classList.add("hidden");

  grid.innerHTML = records
    .map((r) => {
      // Prefer PNG for thumbnail display; fall back to SVG
      const imgUrl = r.png_urls?.[0] || r.svg_urls?.[0] || "";
      const imgHtml = imgUrl
        ? `<img class="card-img" src="${esc(imgUrl)}" alt="${esc(r.headline)}" loading="lazy">`
        : `<div class="card-img card-img-placeholder"></div>`;
      const campaign = r.campaign ? `<div class="card-campaign">${esc(r.campaign)}</div>` : "";
      const tags = (r.tags || [])
        .map((t) => `<span class="tag">${esc(t)}</span>`)
        .join("");
      const date = r.last_updated
        ? `<div class="card-date">${esc(shortDate(r.last_updated))}</div>`
        : "";

      return `
      <div class="card" data-id="${esc(r.id)}">
        ${imgHtml}
        <div class="card-body">
          <div class="card-title">${esc(r.headline)}</div>
          ${campaign}
          <div class="card-foot">
            <div class="card-tags">${tags}</div>
            ${date}
          </div>
        </div>
      </div>`;
    })
    .join("");

  // Attach click handlers to open the lightbox detail view
  grid.querySelectorAll(".card").forEach((card) => {
    card.addEventListener("click", () => {
      const record = records.find((r) => r.id === card.dataset.id);
      if (record) openLightbox(record);
    });
  });
}

// ── Lightbox ────────────────────────────────────────────────────────────
//
// Full-screen overlay showing the image at a larger size along with all
// metadata and download links.  Closed by clicking the backdrop, the X
// button, or pressing Escape.

function openLightbox(record) {
  const lb = document.getElementById("lightbox");
  const img = document.getElementById("lightbox-img");
  const title = document.getElementById("lightbox-title");
  const details = document.getElementById("lightbox-details");
  const links = document.getElementById("lightbox-links");

  // Update URL hash for sharing
  history.replaceState(null, "", "#" + record.id);

  // Use PNG for display (better browser support); fall back to SVG
  img.src = record.png_urls?.[0] || record.svg_urls?.[0] || "";
  title.textContent = record.headline;

  // Build metadata lines, skipping empty fields
  const parts = [];
  if (record.campaign) {
    parts.push(`<span class="detail-label">Campaign:</span> ${esc(record.campaign)}`);
  }
  if (record.relevant_cities) {
    const cities = Array.isArray(record.relevant_cities)
      ? record.relevant_cities.join(", ")
      : record.relevant_cities;
    if (cities) parts.push(`<span class="detail-label">Cities:</span> ${esc(cities)}`);
  }
  if (record.tags && record.tags.length) {
    parts.push(`<span class="detail-label">Tags:</span> ${record.tags.map((t) => esc(t)).join(", ")}`);
  }
  if (record.data_source) {
    parts.push(`<span class="detail-label">Data source:</span> ${esc(record.data_source)}`);
  }
  if (record.last_updated) {
    parts.push(`<span class="detail-label">Last updated:</span> ${esc(record.last_updated)}`);
  }
  if (record.status) {
    parts.push(`<span class="detail-label">Status:</span> ${esc(record.status)}`);
  }
  details.innerHTML = parts.join("<br>");

  // Build action buttons: download links + external links
  const btns = [];
  if (record.png_urls?.[0]) {
    btns.push(`<a href="${esc(record.png_urls[0])}" download class="btn-primary">Download PNG</a>`);
  }
  if (record.svg_urls?.[0]) {
    btns.push(`<a href="${esc(record.svg_urls[0])}" download class="btn-primary">Download SVG</a>`);
  }
  if (record.published_link) {
    btns.push(`<a href="${esc(record.published_link)}" target="_blank" class="btn-secondary">Published link</a>`);
  }
  if (record.data_link) {
    btns.push(`<a href="${esc(record.data_link)}" target="_blank" class="btn-secondary">Data source</a>`);
  }
  links.innerHTML = btns.join("");

  lb.classList.remove("hidden");
  document.body.style.overflow = "hidden"; // Prevent background scrolling
}

function closeLightbox() {
  document.getElementById("lightbox").classList.add("hidden");
  document.body.style.overflow = ""; // Restore scrolling
  history.replaceState(null, "", location.pathname + location.search);
}

function onKeydown(e) {
  if (e.key === "Escape") closeLightbox();
}

// ── Helpers ─────────────────────────────────────────────────────────────

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
                "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * "2026-12-03" → "3 Dec 2026", as in the admin tool.  Read from the string
 * rather than through Date, which would take it as UTC midnight and could
 * show the day before west of Greenwich.  Anything else is shown as it is.
 */
function shortDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m || !MONTHS[m[2] - 1]) return iso;
  return `${Number(m[3])} ${MONTHS[m[2] - 1]} ${m[1]}`;
}

/** Fisher-Yates shuffle — returns a new array in random order. */
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** HTML-escape a string to prevent XSS when inserting into innerHTML. */
function esc(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// ── Go ──────────────────────────────────────────────────────────────────

init();

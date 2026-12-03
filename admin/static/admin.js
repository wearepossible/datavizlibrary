/*
 * Shared form behaviour for the admin tool.
 *
 * Used by both the add/edit form (form.html) and the batch upload wizard
 * (batch_item.html):
 *   - setupAutocomplete()    suggestions for comma-separated fields
 *   - setupCampaignSelect()  filter box + "add a new campaign" for the
 *                            campaign checkbox list
 *   - data-today buttons     fill a date input with today's date
 */

// A button with data-today="<input id>" fills that date input with today.
// Built from local date parts: toISOString() is UTC, and would give
// yesterday's date in the first hour of a British Summer Time day.
document.addEventListener('click', function (e) {
  const button = e.target.closest('[data-today]');
  if (!button) return;
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  const input = document.getElementById(button.dataset.today);
  input.value = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
  // Counts as an edit, like typing would (the batch form's drafts listen for it)
  input.dispatchEvent(new Event('input', { bubbles: true }));
});

// Autocomplete for a comma-separated input (Tags, Cities).
// Suggestions match the text after the last comma, so several values can be
// entered in one field, and values already entered are excluded.
// Up/Down move through the suggestions, Enter takes the highlighted one and
// Escape closes them.  With nothing highlighted, Enter does what it always
// did (submits the form), so it only changes meaning once you've arrowed
// into the list.
function setupAutocomplete(inputId, suggestionsId, options) {
  const input = document.getElementById(inputId);
  const container = document.getElementById(suggestionsId);
  if (!input || !container) return;

  let active = -1;   // index of the highlighted suggestion, -1 for none

  function close() {
    container.innerHTML = '';
    active = -1;
  }

  function highlight(index) {
    const items = container.querySelectorAll('.suggestion');
    active = index;
    items.forEach((item, i) => item.classList.toggle('active', i === index));
    if (items[index]) items[index].scrollIntoView({ block: 'nearest' });
  }

  // Replace the value being typed (after the last comma) with the pick,
  // ready for the next one
  function pick(m) {
    const lastComma = input.value.lastIndexOf(',');
    const prefix = lastComma >= 0 ? input.value.substring(0, lastComma + 1) + ' ' : '';
    input.value = prefix + m + ', ';
    close();
    input.focus();
    // Counts as an edit (for drafts); with nothing after the comma it opens nothing
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  input.addEventListener('input', function () {
    const value = this.value;
    const lastComma = value.lastIndexOf(',');
    const current = (lastComma >= 0 ? value.substring(lastComma + 1) : value).trim().toLowerCase();

    close();
    if (current.length < 1) return;

    const existing = value.substring(0, lastComma >= 0 ? lastComma : 0)
      .split(',').map(s => s.trim().toLowerCase()).filter(Boolean);

    const matches = options.filter(o =>
      o.toLowerCase().includes(current) && !existing.includes(o.toLowerCase())
    ).slice(0, 8);

    matches.forEach((m, i) => {
      const div = document.createElement('div');
      div.className = 'suggestion';
      div.textContent = m;
      div.addEventListener('mousedown', function (e) {
        e.preventDefault(); // Keep focus on input
        pick(m);
      });
      div.addEventListener('mousemove', () => highlight(i));
      container.appendChild(div);
    });
  });

  input.addEventListener('keydown', function (e) {
    const items = container.querySelectorAll('.suggestion');
    if (!items.length) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      highlight(Math.min(active + 1, items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      highlight(Math.max(active - 1, -1));
    } else if (e.key === 'Enter' && active >= 0 && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();   // take the suggestion, don't submit the form
      e.stopPropagation();
      pick(items[active].textContent);
    } else if (e.key === 'Escape') {
      close();
    }
  });

  // Hide suggestions on blur, after a delay so clicks register first
  input.addEventListener('blur', function () {
    setTimeout(close, 200);
  });
}

// Inject a combined filter/add box above a campaign checkbox list.
//
// The list only ever contains campaigns already used by some record, so
// this is also the only way to introduce a new one: type a name that
// doesn't exist and press Enter (or click Add) and it's added to the list,
// ticked, ready to be saved with the record.
//
// Enter is intercepted here.  Without that, a plain text input inside the
// form means pressing Enter submits the record — which is exactly what it
// used to do to anyone who typed a new campaign name and hit Enter.
function setupCampaignSelect(selectId) {
  const select = document.getElementById(selectId);
  if (!select) return;

  const toolbar = document.createElement('div');
  toolbar.className = 'multiselect-toolbar';

  const input = document.createElement('input');
  input.type = 'text';
  input.placeholder = 'Filter, or add new with Enter';
  input.className = 'multiselect-filter';

  const addButton = document.createElement('button');
  // type="button" matters: a bare <button> in a form defaults to submit
  addButton.type = 'button';
  addButton.className = 'multiselect-add';
  addButton.textContent = '+ Add';

  toolbar.appendChild(input);
  toolbar.appendChild(addButton);
  select.insertBefore(toolbar, select.firstChild);

  // Ticked campaigns sit at the top, so what's selected is visible without
  // scrolling; the rest keep their original order below them.
  const labels = Array.from(select.querySelectorAll('.checkbox-label'));

  function tickedFirst() {
    const isTicked = label => label.querySelector('input').checked;
    labels.filter(isTicked)
      .concat(labels.filter(label => !isTicked(label)))
      .forEach(label => select.appendChild(label));
  }

  select.addEventListener('change', function (e) {
    if (e.target.name !== 'campaign') return;
    tickedFirst();
    // Follow a newly ticked box up to where it went
    if (e.target.checked) select.scrollTop = 0;
  });

  /** Find an existing checkbox for this campaign name, ignoring case. */
  function existingCheckbox(name) {
    return Array.from(select.querySelectorAll('input[name="campaign"]'))
      .find(cb => cb.value.toLowerCase() === name.trim().toLowerCase());
  }

  function applyFilter(query) {
    const q = query.toLowerCase();
    select.querySelectorAll('.checkbox-label').forEach(label => {
      label.style.display = label.textContent.toLowerCase().includes(q) ? '' : 'none';
    });
  }

  /** Add a campaign to the list, ticked. */
  function addCampaign(name) {
    const label = document.createElement('label');
    label.className = 'checkbox-label';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.name = 'campaign';
    checkbox.value = name;
    checkbox.checked = true;

    const flag = document.createElement('span');
    flag.className = 'new-flag';
    flag.textContent = 'new';

    label.appendChild(checkbox);
    label.append(' ' + name + ' ');
    label.appendChild(flag);
    labels.unshift(label);
  }

  // Typing a name that already exists just ticks it, so Enter is safe to
  // lean on whether the campaign is new or not.
  function commit() {
    const name = input.value.trim();
    if (!name) return;

    const existing = existingCheckbox(name);
    if (existing) {
      existing.checked = true;
    } else {
      addCampaign(name);
    }

    input.value = '';
    applyFilter('');   // un-hide everything so the ticked box is visible
    tickedFirst();
    select.scrollTop = 0;
    input.focus();
  }

  input.addEventListener('input', function () {
    applyFilter(this.value);
  });

  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();   // don't submit the record
      commit();
    }
  });

  addButton.addEventListener('click', commit);

  tickedFirst();

  return {
    // Tick exactly these campaigns, adding any the list doesn't have yet:
    // a restored draft can name one that was typed in but never saved.
    setTicked(names) {
      const wanted = new Set(names.map(n => n.toLowerCase()));
      select.querySelectorAll('input[name="campaign"]').forEach(cb => {
        cb.checked = wanted.has(cb.value.toLowerCase());
      });
      names.forEach(name => { if (!existingCheckbox(name)) addCampaign(name); });
      tickedFirst();
    },
  };
}

// ── Sync status on the Deploy buttons ──
// How this Mac's copy compares with GitHub (and so with the live site, which
// Netlify builds from it), as an icon on the button with the details in its
// tooltip.  Checked on load, every two minutes, when the tab comes back into
// view, and when the pointer moves onto the button (the server only asks
// GitHub again if it's been a minute).
(function setupSyncStatus() {
  const icons = document.querySelectorAll('[data-sync-status]');
  if (!icons.length) return;

  // ︎ asks for the plain-text glyph, not the emoji
  const STATES = {
    clean:    ['✓',  'Live site up to date'],
    push:     ['↑',  'Changes to publish'],
    pull:     ['↓',  'Updates on GitHub to pull in'],
    both:     ['⇅',  'Changes to publish, and updates on GitHub to pull in'],
    conflict: ['⚠︎', 'Conflict with GitHub'],
    offline:  ['⊘',  "Can't reach GitHub"],
    error:    ['?',  "Couldn't check GitHub"],
  };

  function plural(n, word) { return `${n} ${word}${n === 1 ? '' : 's'}`; }

  function details(s) {
    const lines = [];
    if (s.uncommitted) lines.push('Record changes on this Mac not yet published.');
    if (s.ahead) lines.push(`${plural(s.ahead, 'commit')} on this Mac not yet on GitHub.`);
    if (s.behind) lines.push(`${plural(s.behind, 'commit')} on GitHub not yet on this Mac — Deploy pulls ${s.behind === 1 ? 'it' : 'them'} in first.`);
    if (s.state === 'conflict') lines.push('They change the same lines, so Deploy will stop before publishing and the clash needs sorting out by hand.');
    if (!s.reachable) lines.push(`So this may be out of date. (${s.fetch_error})`);
    lines.push(`Checked GitHub at ${s.checked_at}.`);
    return lines.join('\n');
  }

  function show(s) {
    let state = s.state, extra;
    if (state === 'error') extra = s.message;
    else {
      if (!s.reachable) state = 'offline';
      extra = details(s);
    }
    let [icon, label] = STATES[state];
    if (state === 'offline' && (s.uncommitted || s.ahead)) label += ' · changes to publish';
    icons.forEach(el => {
      el.hidden = false;
      el.className = `sync-icon sync-${state}`;
      el.textContent = icon;
      el.closest('button').title = `${label}\n\n${extra}`;
    });
  }

  let timer;
  function check() {
    clearTimeout(timer);
    fetch('/sync/status')
      .then(r => r.json())
      .then(s => {
        // A deploy is using git just now: keep what's shown, look again soon
        if (s.state === 'busy') { timer = setTimeout(check, 3000); return; }
        show(s);
        timer = setTimeout(check, 120000);
      })
      .catch(() => { timer = setTimeout(check, 120000); });
  }

  icons.forEach(el => el.closest('button').addEventListener('mouseenter', check));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check();
  });
  check();
})();

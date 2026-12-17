import {
  VERSION,
  TEAMS,
  DEFAULT,
  minute,
  time,
  slots,
  ensure,
  conflicts,
  normalize
} from './logic.mjs';

import {
  getToken,
  setToken,
  isAdminMode,
  setAdminMode,
  loadPublicJson,
  saveRepoJson,
  parseLocalOfficialGames
} from './github-store.mjs';

const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

let settings = {};
let games = [];
let official = [];
let day = today();
let tab = 'dashboard';

const notify = (msg, isError = false) => {
  const el = $('notice');
  el.textContent = msg;
  el.style.color = isError ? '#b91c1c' : '#08613c';
};

async function updateCheck() {
  if (!('serviceWorker' in navigator) || (location.protocol !== 'https:' && location.hostname !== 'localhost')) return;
  try {
    const reg = await navigator.serviceWorker.register('./sw.js');
    await reg.update();
  } catch (e) {
    console.warn('SW Registrierung:', e);
  }
}

updateCheck();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') updateCheck();
});

async function loadAllData(showFeedback = false) {
  $('syncBadge').textContent = 'Aktualisiere Daten ...';
  try {
    const [liveJson, testJson, settingsJson] = await Promise.all([
      loadPublicJson('spiele-live.json', { games: [] }),
      loadPublicJson('testspiele.json', { games: [] }),
      loadPublicJson('settings.json', {})
    ]);

    official = parseLocalOfficialGames(liveJson);
    games = Array.isArray(testJson?.games) ? testJson.games : [];
    settings = settingsJson && typeof settingsJson === 'object' ? settingsJson : {};

    const stand = liveJson?.updatedAt
      ? new Date(liveJson.updatedAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })
      : 'lokal';

    $('syncBadge').textContent = `v${VERSION} · Stand: ${stand} · ${official.length} Ligaspiele`;
    if (showFeedback) notify('Spielpläne erfolgreich aktualisiert.');
    render();
  } catch (err) {
    $('syncBadge').textContent = 'Offline-Modus';
    notify('Fehler beim Laden: ' + err.message, true);
  }
}

$('refreshBtn').onclick = () => loadAllData(true);

const dayGames = (d) => games.filter((x) => x.date === d);
const dayOfficial = (d) => official.filter((x) => x.date === d);

function matchOfficial(g) {
  return official.some(
    (o) =>
      o.date === g.date &&
      o.team === g.team &&
      normalize(o.opponent) === normalize(g.opponent) &&
      o.kickoff === g.kickoff
  );
}

function card(g) {
  const admin = isAdminMode();
  const canEdit = !g.imported && (admin || g.status === 'red');
  const placeLabel = g.place === 'extern' ? `Extern (${g.venue || 'Auswärts'})` : g.place === 'rasen' ? 'Rasen' : 'Kunstrasen';

  return `<article class="card">
    <strong>${esc(g.team)} · ${esc(g.opponent)}</strong>
    <p>${esc(g.date)} · ${esc(placeLabel)} · Anstoß ${esc(g.kickoff)}</p>
    <p>${
      g.imported
        ? (g.sgvHerren ? '⚠️ SGV-Heimspiel (Geländesperre)' : '⚽ Ligaspiel (FUSSBALL.DE)')
        : g.status === 'green'
        ? '🟢 DFBnet bestätigt'
        : '🔴 Noch nicht in DFBnet'
    } · ${esc(g.creatorName || 'FUSSBALL.DE')}${
    !g.imported && g.status === 'red' && matchOfficial(g)
      ? ' · Passendes Ligaspiel gefunden, DFBnet-Bestätigung erforderlich'
      : ''
  }</p>
    <div class="row" style="margin-top: 0.5rem; flex-wrap: wrap;">
      ${
        canEdit
          ? `<button type="button" data-edit="${esc(g.id)}">Bearbeiten</button>
             <button type="button" data-delete="${esc(g.id)}">Löschen</button>`
          : ''
      }
      ${
        !g.imported && admin
          ? `<button type="button" data-status="${esc(g.id)}">${
              g.status === 'green' ? 'Auf Rot setzen' : 'DFBnet bestätigen'
            }</button>`
          : ''
      }
    </div>
  </article>`;
}

function render() {
  document.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  let h = '';

  if (tab === 'dashboard') {
    h = `<h2>Dashboard</h2>
      <div class="grid">
        <div class="card">Offene Testspiele<br><strong>${games.filter((g) => g.status === 'red').length}</strong></div>
        <div class="card">DFBnet bestätigt<br><strong>${games.filter((g) => g.status === 'green').length}</strong></div>
        <div class="card">Heim-Ligaspiele<br><strong>${official.length}</strong></div>
      </div>
      <p><button type="button" data-new="">+ Neues Testspiel eintragen</button></p>
      <h3>Nächste Spiele</h3>
      ${
        [...games, ...official.map((x) => ({ ...x, imported: true }))]
          .filter((g) => g.date >= today())
          .sort((a, b) => (a.date + a.kickoff).localeCompare(b.date + b.kickoff))
          .slice(0, 12)
          .map(card)
          .join('') || '<p>Keine anstehenden Spiele gefunden.</p>'
      }`;
  }

  if (tab === 'calendar') {
    const d = new Date(day + 'T12:00:00');
    const y = d.getFullYear();
    const m = d.getMonth();
    const start = (new Date(y, m, 1).getDay() + 6) % 7;
    const n = new Date(y, m + 1, 0).getDate();

    h = `<div class="row" style="justify-content: space-between;">
        <button type="button" data-month="-1">‹ Vorheriger</button>
        <h2>${d.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}</h2>
        <button type="button" data-month="1">Nächster ›</button>
      </div>
      <p>Grün: frei · Orange: teilweise belegt · Rot: gesperrt/voll</p>
      <div class="calendar">
        ${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((x) => `<b>${x}</b>`).join('')}
        ${'<span></span>'.repeat(start)}`;

    for (let i = 1; i <= n; i++) {
      const date = `${y}-${String(m + 1).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
      const all = slots(date, settings);
      const busy = ['kunstrasen', 'rasen'].reduce(
        (s, p) =>
          s +
          all.filter(
            (a) =>
              conflicts(
                { date, place: p, start: a[0], end: a[1], kickoff: time(minute(a[0]) + 60), team: 'U15' },
                dayGames(date),
                dayOfficial(date)
              ).length
          ).length,
        0
      );
      const total = all.length * 2;
      h += `<button type="button" class="${busy === 0 ? 'free' : busy >= total ? 'full' : 'partial'}" data-day="${date}">
        ${i}<br><small>${busy}/${total}</small>
      </button>`;
    }

    h += `</div><h3>Spieltag ${esc(day)}</h3>` + dayOfficial(day).map((x) => card({ ...x, imported: true })).join('');

    for (const p of ['kunstrasen', 'rasen']) {
      h += `<h3>${p === 'rasen' ? 'Rasen' : 'Kunstrasen'}</h3><div class="grid">`;
      for (const [sStart, sEnd] of slots(day, settings)) {
        const g = dayGames(day).find((x) => x.place === p && x.start === sStart);
        const c = conflicts(
          { date: day, place: p, start: sStart, end: sEnd, kickoff: time(minute(sStart) + 60), team: 'U15' },
          dayGames(day),
          dayOfficial(day)
        );
        h += `<button type="button" class="${g ? 'full' : c.length ? 'partial' : 'free'}" ${
          g
            ? `data-edit="${esc(g.id)}"`
            : c.length
            ? 'disabled'
            : `data-new="${p}|${sStart}|${sEnd}"`
        }>
          ${sStart}–${sEnd}<br>
          <small>${g ? `${esc(g.team)}: ${esc(g.opponent)}` : c.length ? esc(c[0]) : 'Frei'}</small>
        </button>`;
      }
      h += '</div>';
    }

    h += `<h3>Extern</h3>
      ${dayGames(day).filter((g) => g.place === 'extern').map(card).join('')}
      <p><button type="button" data-new="">+ Testspiel anlegen</button></p>`;
  }

  if (tab === 'games') {
    h = `<h2>Alle Spiele</h2>
      <p><button type="button" data-new="">+ Testspiel anlegen</button></p>
      ${
        [...games, ...official.map((x) => ({ ...x, imported: true }))]
          .sort((a, b) => (a.date + a.kickoff).localeCompare(b.date + b.kickoff))
          .map(card)
          .join('') || '<p>Keine Spiele vorhanden.</p>'
      }`;
  }

  if (tab === 'admin') {
    const tokenSaved = !!getToken();
    const admin = isAdminMode();

    h = `<h2>Verwaltung &amp; Synchronisation</h2>
      <div class="card">
        <h3>1. Vereins-Zugang (Speichern &amp; Synchronisieren)</h3>
        <p>Damit neue Testspiele für alle Trainer zentral gespeichert werden können, muss einmalig der Vereins-Token hinterlegt sein.</p>
        <form id="tokenForm">
          <label>GitHub-Token (Fine-grained Token für dieses Repo)
            <input type="password" name="token" value="${esc(getToken())}" placeholder="github_pat_...">
          </label>
          <div class="row" style="flex-wrap: wrap;">
            <button type="submit">Token speichern</button>
            ${tokenSaved ? '<button type="button" id="clearTokenBtn">Token entfernen</button>' : ''}
          </div>
        </form>
        <p style="margin-top: 0.75rem;">Status: <strong>${tokenSaved ? '✅ Verbunden' : '⚠️ Nur Lesemodus'}</strong></p>
      </div>

      <div class="card">
        <h3>2. Admin-Modus (DFBnet-Bestätigung &amp; Slots)</h3>
        <p>Im Admin-Modus kannst du Testspiele auf „DFBnet bestätigt (Grün)“ setzen und Platz-Zeiten ändern.</p>
        <button type="button" id="toggleAdminBtn">
          ${admin ? '🔓 Admin-Modus aktiv (Beenden)' : '🔒 Admin-Modus aktivieren'}
        </button>
      </div>

      ${
        admin
          ? `<div class="card">
              <h3>3. Zeitslots verwalten</h3>
              <form id="slotsForm">
                <label>Sommerslots (Format: HH:MM-HH:MM pro Zeile)
                  <textarea name="summer">${(settings.summer || DEFAULT.summer).map((x) => x.join('-')).join('\n')}</textarea>

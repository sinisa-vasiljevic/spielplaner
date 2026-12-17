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

const el = (tag, attrs = {}, children = []) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v === null || v === undefined) continue;
    if (k === 'className') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'style') node.setAttribute('style', v);
    else if (k.startsWith('data-')) node.setAttribute(k, v);
    else if (k === 'onclick') node.onclick = v;
    else if (k === 'disabled') node.disabled = !!v;
    else if (k === 'required') node.required = !!v;
    else if (k === 'selected') node.selected = !!v;
    else if (k === 'value') node.value = v;
    else if (k === 'type') node.type = v;
    else if (k === 'name') node.name = v;
    else if (k === 'placeholder') node.placeholder = v;
    else node.setAttribute(k, v);
  }
  for (const child of Array.isArray(children) ? children : [children]) {
    if (child === null || child === undefined || child === false) continue;
    node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
};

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
  const box = $('notice');
  if (!box) return;
  box.textContent = msg;
  box.style.color = isError ? '#b91c1c' : '#08613c';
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
  if (document.visibilityState === 'visible') {
    updateCheck();
    loadAllData(false);
  }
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
    $('syncBadge').textContent = 'Fehler beim Laden';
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

function buildCard(g) {
  const admin = isAdminMode();
  const canEdit = !g.imported && (admin || g.status === 'red');
  const placeLabel =
    g.place === 'extern' ? `Extern (${g.venue || 'Auswärts'})` : g.place === 'rasen' ? 'Rasen' : 'Kunstrasen';

  let statusText = g.imported
    ? g.sgvHerren
      ? '⚠️ SGV-Heimspiel (Geländesperre)'
      : '⚽ Ligaspiel (FUSSBALL.DE)'
    : g.status === 'green'
    ? '🟢 DFBnet bestätigt'
    : '🔴 Noch nicht in DFBnet';

  statusText += ` · ${g.creatorName || 'FUSSBALL.DE'}`;
  if (!g.imported && g.status === 'red' && matchOfficial(g)) {
    statusText += ' · Passendes Ligaspiel gefunden, DFBnet-Bestätigung erforderlich';
  }

  const actions = [];
  if (canEdit) {
    actions.push(el('button', { type: 'button', 'data-edit': g.id, text: 'Bearbeiten' }));
    actions.push(el('button', { type: 'button', 'data-delete': g.id, text: 'Löschen' }));
  }
  if (!g.imported && admin) {
    actions.push(
      el('button', {
        type: 'button',
        'data-status': g.id,
        text: g.status === 'green' ? 'Auf Rot setzen' : 'DFBnet bestätigen'
      })
    );
  }

  return el('article', { className: 'card' }, [
    el('strong', { text: `${g.team} · ${g.opponent}` }),
    el('p', { text: `${g.date} · ${placeLabel} · Anstoß ${g.kickoff}` }),
    el('p', { text: statusText }),
    actions.length ? el('div', { className: 'row', style: 'margin-top:0.5rem;flex-wrap:wrap;' }, actions) : null
  ]);
}

function render() {
  document.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  const view = $('view');
  view.innerHTML = '';

  if (tab === 'dashboard') {
    const openCount = String(games.filter((g) => g.status === 'red').length);
    const greenCount = String(games.filter((g) => g.status === 'green').length);
    const officialCount = String(official.length);

    view.appendChild(el('h2', { text: 'Dashboard' }));
    view.appendChild(
      el('div', { className: 'grid' }, [
        el('div', { className: 'card' }, ['Offene Testspiele', el('br'), el('strong', { text: openCount })]),
        el('div', { className: 'card' }, ['DFBnet bestätigt', el('br'), el('strong', { text: greenCount })]),
        el('div', { className: 'card' }, ['Heim-Ligaspiele', el('br'), el('strong', { text: officialCount })])
      ])
    );
    view.appendChild(
      el('p', {}, [el('button', { type: 'button', 'data-new': '', text: '+ Neues Testspiel eintragen' })])
    );
    view.appendChild(el('h3', { text: 'Nächste Spiele' }));

    const upcoming = [...games, ...official.map((x) => ({ ...x, imported: true }))]
      .filter((g) => g.date >= today())
      .sort((a, b) => (a.date + a.kickoff).localeCompare(b.date + b.kickoff))
      .slice(0, 12);

    if (!upcoming.length) {
      view.appendChild(el('p', { text: 'Keine anstehenden Spiele gefunden.' }));
    } else {
      upcoming.forEach((g) => view.appendChild(buildCard(g)));
    }
  }

  if (tab === 'calendar') {
    const d = new Date(day + 'T12:00:00');
    const y = d.getFullYear();
    const m = d.getMonth();
    const start = (new Date(y, m, 1).getDay() + 6) % 7;
    const n = new Date(y, m + 1, 0).getDate();

    view.appendChild(
      el('div', { className: 'row', style: 'justify-content:space-between;' }, [
        el('button', { type: 'button', 'data-month': '-1', text: '‹ Vorheriger' }),
        el('h2', { text: d.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }) }),
        el('button', { type: 'button', 'data-month': '1', text: 'Nächster ›' })
      ])
    );
    view.appendChild(el('p', { text: 'Grün: frei · Orange: teilweise belegt · Rot: gesperrt/voll' }));

    const calGrid = el('div', { className: 'calendar' });
    ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].forEach((wd) => calGrid.appendChild(el('b', { text: wd })));
    for (let s = 0; s < start; s++) calGrid.appendChild(el('span'));

    for (let i = 1; i <= n; i++) {
      const date = `${y}-${String(m + 1).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
      const all = slots(date, settings);
      const busy = ['kunstrasen', 'rasen'].reduce(
        (sum, p) =>
          sum +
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
      const cls = busy === 0 ? 'free' : busy >= total ? 'full' : 'partial';
      calGrid.appendChild(
        el('button', { type: 'button', className: cls, 'data-day': date }, [
          String(i),
          el('br'),
          el('small', { text: `${busy}/${total}` })
        ])
      );
    }
    view.appendChild(calGrid);

    view.appendChild(el('h3', { text: `Spieltag ${day}` }));
    dayOfficial(day).forEach((x) => view.appendChild(buildCard({ ...x, imported: true })));

    for (const p of ['kunstrasen', 'rasen']) {
      view.appendChild(el('h3', { text: p === 'rasen' ? 'Rasen' : 'Kunstrasen' }));
      const slotGrid = el('div', { className: 'grid' });
      for (const [sStart, sEnd] of slots(day, settings)) {
        const g = dayGames(day).find((x) => x.place === p && x.start === sStart);
        const c = conflicts(
          { date: day, place: p, start: sStart, end: sEnd, kickoff: time(minute(sStart) + 60), team: 'U15' },
          dayGames(day),
          dayOfficial(day)
        );
        const btnAttrs = {
          type: 'button',
          className: g ? 'full' : c.length ? 'partial' : 'free'
        };
        if (g) btnAttrs['data-edit'] = g.id;
        else if (c.length) btnAttrs.disabled = true;
        else btnAttrs['data-new'] = `${p}|${sStart}|${sEnd}`;

        slotGrid.appendChild(
          el('button', btnAttrs, [
            `${sStart}–${sEnd}`,
            el('br'),
            el('small', { text: g ? `${g.team}: ${g.opponent}` : c.length ? c[0] : 'Frei' })
          ])
        );
      }
      view.appendChild(slotGrid);
    }

    view.appendChild(el('h3', { text: 'Extern' }));
    dayGames(day)
      .filter((g) => g.place === 'extern')

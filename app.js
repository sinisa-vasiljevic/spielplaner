import {
  TEAM,
  DEFAULT,
  mins,
  clock,
  summer,
  officialMatches,
  conflicts,
  validate
} from './logic.mjs';

import {
  getToken,
  setToken,
  isAdminMode,
  setAdminMode,
  loadPublicJson,
  saveRepoJson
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

function getSlotsForDate(date, cfg) {
  const mode = cfg?.overrides?.[date];
  const isSum = mode === 'summer' ? true : mode === 'winter' ? false : summer(date);
  return isSum ? (cfg?.summer || DEFAULT.summer) : (cfg?.winter || DEFAULT.winter);
}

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
    console.warn('SW:', e);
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

    const rawOfficial = Array.isArray(liveJson?.games) ? liveJson.games : [];
    official = rawOfficial.filter((x) => String(x.status || '').toLowerCase() !== 'abgesetzt');
    games = Array.isArray(testJson?.games) ? testJson.games : [];
    settings = settingsJson && typeof settingsJson === 'object' ? settingsJson : {};

    const stand = liveJson?.updatedAt
      ? new Date(liveJson.updatedAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })
      : 'lokal';

    const homeCount = official.filter((x) => x.locationType === 'home').length;
    $('syncBadge').textContent = `Stand: ${stand} · ${homeCount} Heim-Ligaspiele`;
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

function buildCard(g) {
  const admin = isAdminMode();
  const isOfficial = !!g.imported;
  const teamName = TEAM[g.teamId] || g.label || g.teamId || '';
  const kickoff = g.kickoff || g.time || '';
  const placeLabel = isOfficial
    ? `${g.pitch || g.surface || g.venue || 'Heimspiel'}`
    : g.place === 'extern'
    ? `Extern (${g.venue || 'Auswärts'})`
    : g.place === 'rasen'
    ? 'Rasen'
    : 'Kunstrasen';

  let statusText = isOfficial
    ? g.club === 'sgv'
      ? '⚠️ SGV-Heimspiel (Geländesperre)'
      : '⚽ Ligaspiel (FUSSBALL.DE)'
    : g.status === 'green'
    ? '🟢 DFBnet bestätigt'
    : '🔴 Noch nicht in DFBnet';

  statusText += ` · ${g.creatorName || g.source || 'FUSSBALL.DE'}`;

  if (!isOfficial && g.status === 'red' && officialMatches(g, official).length > 0) {
    statusText += ' · Passendes Spiel in FUSSBALL.DE gefunden, DFBnet-Bestätigung erforderlich';
  }

  const actions = [];
  if (!isOfficial && (admin || g.status === 'red')) {
    actions.push(el('button', { type: 'button', 'data-edit': g.id, text: 'Bearbeiten' }));
    actions.push(el('button', { type: 'button', 'data-delete': g.id, text: 'Löschen' }));
  }
  if (!isOfficial && admin) {
    actions.push(
      el('button', {
        type: 'button',
        'data-status': g.id,
        text: g.status === 'green' ? 'Auf Rot setzen' : 'DFBnet bestätigen'
      })
    );
  }

  return el('article', { className: 'card' }, [
    el('strong', { text: `${teamName} · ${g.opponent}` }),
    el('p', { text: `${g.date} · ${placeLabel} · Anstoß ${kickoff}` }),
    el('p', { text: statusText }),
    actions.length ? el('div', { className: 'row', style: 'margin-top:0.5rem;flex-wrap:wrap;' }, actions) : null
  ]);
}
function render() {
  document.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  const view = $('view');
  view.innerHTML = '';

  const homeOfficial = official.filter((x) => x.locationType === 'home');

  if (tab === 'dashboard') {
    view.appendChild(el('h2', { text: 'Dashboard' }));
    view.appendChild(
      el('div', { className: 'grid' }, [
        el('div', { className: 'card' }, [
          'Offene Testspiele',
          el('br'),
          el('strong', { text: String(games.filter((g) => g.status === 'red').length) })
        ]),
        el('div', { className: 'card' }, [
          'DFBnet bestätigt',
          el('br'),
          el('strong', { text: String(games.filter((g) => g.status === 'green').length) })
        ]),
        el('div', { className: 'card' }, [
          'Heim-Ligaspiele',
          el('br'),
          el('strong', { text: String(homeOfficial.length) })
        ])
      ])
    );
    view.appendChild(
      el('p', {}, [el('button', { type: 'button', 'data-new': '', text: '+ Neues Testspiel eintragen' })])
    );
    view.appendChild(el('h3', { text: 'Nächste Spiele' }));

    const upcoming = [...games, ...homeOfficial.map((x) => ({ ...x, imported: true }))]
      .filter((g) => g.date >= today())
      .sort((a, b) => (a.date + (a.kickoff || a.time || '')).localeCompare(b.date + (b.kickoff || b.time || '')))
      .slice(0, 12);

    if (!upcoming.length) view.appendChild(el('p', { text: 'Keine anstehenden Spiele gefunden.' }));
    else upcoming.forEach((g) => view.appendChild(buildCard(g)));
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
      const all = getSlotsForDate(date, settings);
      const busy = ['kunstrasen', 'rasen'].reduce(
        (sum, p) =>
          sum +
          all.filter(
            (a) =>
              conflicts(
                { date, place: p, start: a[0], end: a[1], kickoff: clock(mins(a[0]) + 60), teamId: 'u15' },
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
    dayOfficial(day)
      .filter((x) => x.locationType === 'home')
      .forEach((x) => view.appendChild(buildCard({ ...x, imported: true })));

    for (const p of ['kunstrasen', 'rasen']) {
      view.appendChild(el('h3', { text: p === 'rasen' ? 'Rasen' : 'Kunstrasen' }));
      const slotGrid = el('div', { className: 'grid' });
      for (const [sStart, sEnd] of getSlotsForDate(day, settings)) {
        const g = dayGames(day).find((x) => x.place === p && x.start === sStart);
        const c = conflicts(
          { date: day, place: p, start: sStart, end: sEnd, kickoff: clock(mins(sStart) + 60), teamId: 'u15' },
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
            el('small', { text: g ? `${TEAM[g.teamId] || g.teamId}: ${g.opponent}` : c.length ? c[0] : 'Frei' })
          ])
        );
      }
      view.appendChild(slotGrid);
    }

    view.appendChild(el('h3', { text: 'Extern' }));
    dayGames(day)
      .filter((g) => g.place === 'extern')
      .forEach((g) => view.appendChild(buildCard(g)));
    view.appendChild(el('p', {}, [el('button', { type: 'button', 'data-new': '', text: '+ Testspiel anlegen' })]));
  }

  if (tab === 'games') {
    view.appendChild(el('h2', { text: 'Alle Spiele' }));
    view.appendChild(el('p', {}, [el('button', { type: 'button', 'data-new': '', text: '+ Testspiel anlegen' })]));
    const allGames = [...games, ...homeOfficial.map((x) => ({ ...x, imported: true }))].sort((a, b) =>
      (a.date + (a.kickoff || a.time || '')).localeCompare(b.date + (b.kickoff || b.time || ''))
    );
    if (!allGames.length) view.appendChild(el('p', { text: 'Keine Spiele vorhanden.' }));
    else allGames.forEach((g) => view.appendChild(buildCard(g)));
  }

  if (tab === 'admin') {
    const tokenSaved = !!getToken();
    const admin = isAdminMode();

    view.appendChild(el('h2', { text: 'Verwaltung & Synchronisation' }));

    const tokenForm = el('form', { id: 'tokenForm' }, [
      el('label', {}, [
        'GitHub-Token (Fine-grained Token für dieses Repo)',
        el('input', { type: 'password', name: 'token', value: getToken(), placeholder: 'github_pat_...' })
      ]),
      el('div', { className: 'row', style: 'flex-wrap:wrap;' }, [
        el('button', { type: 'submit', text: 'Token speichern' }),
        tokenSaved ? el('button', { type: 'button', id: 'clearTokenBtn', text: 'Token entfernen' }) : null
      ])
    ]);

    view.appendChild(
      el('div', { className: 'card' }, [
        el('h3', { text: '1. Vereins-Zugang (Speichern & Synchronisieren)' }),
        el('p', {
          text: 'Damit neue Testspiele für alle Trainer zentral gespeichert werden können, muss einmalig der Vereins-Token hinterlegt sein.'
        }),
        tokenForm,
        el('p', { style: 'margin-top:0.75rem;' }, [
          'Status: ',
          el('strong', { text: tokenSaved ? '✅ Verbunden' : '⚠️ Nur Lesemodus' })
        ])
      ])
    );

    view.appendChild(
      el('div', { className: 'card' }, [
        el('h3', { text: '2. Admin-Modus (DFBnet-Bestätigung & Slots)' }),
        el('p', {
          text: 'Im Admin-Modus kannst du Testspiele auf „DFBnet bestätigt (Grün)“ setzen und Platz-Zeiten ändern.'
        }),
        el('button', {
          type: 'button',
          id: 'toggleAdminBtn',
          text: admin ? '🔓 Admin-Modus aktiv (Beenden)' : '🔒 Admin-Modus aktivieren'
        })
      ])
    );

    if (admin) {
      const summerVal = (settings.summer || DEFAULT.summer).map((x) => x.join('-')).join(', ');
      const winterVal = (settings.winter || DEFAULT.winter).map((x) => x.join('-')).join(', ');

      const slotsForm = el('form', { id: 'slotsForm' }, [
        el('label', {}, [
          'Sommerslots (kommagetrennt, z.B. 09:00-12:00, 12:00-15:00)',
          el('input', { type: 'text', name: 'summer', value: summerVal })
        ]),
        el('label', {}, [
          'Winterslots (kommagetrennt, z.B. 09:00-12:00, 12:00-15:00)',
          el('input', { type: 'text', name: 'winter', value: winterVal })
        ]),
        el('button', { type: 'submit', text: 'Slots dauerhaft speichern' })
      ]);

      view.appendChild(
        el('div', { className: 'card' }, [
          el('h3', { text: '3. Zeitslots verwalten' }),
          slotsForm,
          el('h4', { style: 'margin-top:1rem;', text: `Tages-Modus für ${day}` }),
          el('div', { className: 'row', style: 'flex-wrap:wrap;' }, [
            el('button', { type: 'button', 'data-mode': 'summer', text: 'Sommer' }),
            el('button', { type: 'button', 'data-mode': 'winter', text: 'Winter' }),
            el('button', { type: 'button', 'data-mode': 'auto', text: 'Automatisch' })
          ])
        ])
      );
    }
  }
}
function extra(g = {}) {
  const f = $('gameForm');
  const place = f.elements.place.value;
  const date = f.elements.date.value;
  const container = $('gameExtra');
  container.innerHTML = '';

  if (place === 'extern') {
    container.appendChild(
      el('label', {}, [
        'Anstoßzeit',
        el('input', { type: 'time', name: 'kickoff', required: true, value: g.kickoff || '' })
      ])
    );
    container.appendChild(
      el('label', {}, [
        'Externes Sportgelände',
        el('input', { type: 'text', name: 'venue', required: true, value: g.venue || '' })
      ])
    );
  } else {
    const sel = el('select', { name: 'slot', required: true });
    for (const [a, b] of getSlotsForDate(date, settings)) {
      sel.appendChild(
        el('option', {
          value: `${a}|${b}`,
          selected: g.start === a,
          text: `${a}–${b} · Anstoß ${clock(mins(a) + 60)}`
        })
      );
    }
    container.appendChild(el('label', {}, ['Zeitslot', sel]));
  }
}

function edit(id = '', preset = '') {
  const g = games.find((x) => x.id === id) || {};
  const f = $('gameForm');
  f.reset();
  f.elements.id.value = id;
  f.elements.date.value = g.date || day;

  const teamSel = f.elements.team;
  teamSel.innerHTML = '';
  Object.entries(TEAM).forEach(([k, label]) => teamSel.appendChild(el('option', { value: k, text: label })));
  teamSel.value = g.teamId || localStorage.getItem('vfr-team') || 'u15';

  f.elements.opponent.value = g.opponent || '';
  f.elements.creatorName.value = g.creatorName || localStorage.getItem('vfr-trainer') || '';
  f.elements.place.value = g.place || preset.split('|')[0] || 'kunstrasen';
  f.elements.referee.value = g.referee === false ? 'no' : 'yes';
  extra(g);

  if (preset) {
    const [, a, b] = preset.split('|');
    if (a && f.elements.slot) f.elements.slot.value = `${a}|${b}`;
  }
  $('dialog').showModal();
}

$('cancel').onclick = () => $('dialog').close();
$('gameForm').addEventListener('change', (e) => {
  if (['place', 'date'].includes(e.target.name)) extra();
});

$('gameForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  const old = games.find((x) => x.id === f.id);

  const g = {
    id: old?.id || crypto.randomUUID(),
    date: f.date,
    teamId: f.team,
    label: TEAM[f.team] || f.team,
    opponent: f.opponent.trim(),
    place: f.place,
    referee: f.referee === 'yes',
    venue: f.place === 'extern' ? f.venue.trim() : 'Frankenstadion',
    start: '',
    end: '',
    kickoff: f.kickoff || '',
    creatorName: f.creatorName.trim(),
    createdAt: old?.createdAt || new Date().toISOString(),
    status: old?.status || 'red'
  };

  if (g.place !== 'extern') {
    [g.start, g.end] = f.slot.split('|');
    g.kickoff = clock(mins(g.start) + 60);
  }

  try {
    if (old && !isAdminMode() && old.status === 'green') {
      throw Error('Bereits DFBnet-bestätigte Spiele können nur vom Admin geändert werden.');
    }

    const latestJson = await loadPublicJson('testspiele.json', { games });
    const latestGames = Array.isArray(latestJson?.games) ? latestJson.games : games;

    validate(
      g,
      latestGames.filter((x) => x.date === g.date && x.id !== g.id),
      dayOfficial(g.date)
    );

    const updatedGames = [...latestGames.filter((x) => x.id !== g.id), g];
    notify('Speichere Testspiel zentral ...');
    await saveRepoJson('testspiele.json', { games: updatedGames }, `Testspiel ${g.label} vs ${g.opponent}`);

    games = updatedGames;
    localStorage.setItem('vfr-team', g.teamId);
    localStorage.setItem('vfr-trainer', g.creatorName);
    $('dialog').close();
    notify('Testspiel erfolgreich gespeichert und synchronisiert!');
    render();
  } catch (err) {
    notify(err.message, true);
  }
});

$('view').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;

  try {
    if (b.dataset.new !== undefined) edit('', b.dataset.new);
    if (b.dataset.edit) edit(b.dataset.edit);

    if (b.dataset.day) {
      day = b.dataset.day;
      render();
    }

    if (b.dataset.month) {
      const d = new Date(day + 'T12:00:00');
      d.setDate(1);
      d.setMonth(d.getMonth() + Number(b.dataset.month));
      day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
      render();
    }

    if (b.dataset.delete) {
      const g = games.find((x) => x.id === b.dataset.delete);
      if (!g || !confirm(`Testspiel ${g.label || g.teamId} gegen ${g.opponent} wirklich löschen?`)) return;
      if (!isAdminMode() && g.status === 'green') throw Error('Bestätigte Spiele darf nur der Admin löschen.');

      const latestJson = await loadPublicJson('testspiele.json', { games });
      const latestGames = Array.isArray(latestJson?.games) ? latestJson.games : games;
      const updatedGames = latestGames.filter((x) => x.id !== g.id);

      notify('Lösche Testspiel ...');
      await saveRepoJson('testspiele.json', { games: updatedGames }, `Testspiel gelöscht: ${g.label || g.teamId}`);
      games = updatedGames;
      notify('Testspiel gelöscht.');
      render();
    }

    if (b.dataset.status) {
      if (!isAdminMode()) throw Error('Nur im Admin-Modus möglich.');
      const latestJson = await loadPublicJson('testspiele.json', { games });
      const latestGames = Array.isArray(latestJson?.games) ? latestJson.games : games;
      const target = latestGames.find((x) => x.id === b.dataset.status);
      if (!target) return;

      const nextStatus = target.status === 'green' ? 'red' : 'green';
      const updatedGames = latestGames.map((x) => (x.id === target.id ? { ...x, status: nextStatus } : x));

      notify('Aktualisiere DFBnet-Status ...');
      await saveRepoJson('testspiele.json', { games: updatedGames }, `Status ${nextStatus}: ${target.label || target.teamId}`);
      games = updatedGames;
      notify(nextStatus === 'green' ? 'Als DFBnet-bestätigt markiert.' : 'Status auf Rot zurückgesetzt.');
      render();
    }

    if (b.dataset.mode) {
      if (!isAdminMode()) throw Error('Nur im Admin-Modus möglich.');
      const overrides = { ...(settings.overrides || {}) };
      if (b.dataset.mode === 'auto') delete overrides[day];
      else overrides[day] = b.dataset.mode;

      const nextSettings = { ...settings, overrides };
      notify('Speichere Tages-Modus ...');
      await saveRepoJson('settings.json', nextSettings, `Tages-Modus ${day}: ${b.dataset.mode}`);
      settings = nextSettings;
      notify('Tages-Modus gespeichert.');
      render();
    }

    if (b.id === 'clearTokenBtn') {
      setToken('');
      notify('Token wurde von diesem Gerät entfernt.');
      render();
    }

    if (b.id === 'toggleAdminBtn') {
      if (!isAdminMode() && !getToken()) {
        throw Error('Bitte zuerst oben den Vereins-Token speichern.');
      }
      setAdminMode(!isAdminMode());
      notify(isAdminMode() ? 'Admin-Modus aktiviert.' : 'Admin-Modus beendet.');
      render();
    }
  } catch (err) {
    notify(err.message, true);
  }
});

$('view').addEventListener('submit', async (e) => {
  e.preventDefault();

  if (e.target.id === 'tokenForm') {
    const f = new FormData(e.target);
    setToken(f.get('token'));
    notify('Vereins-Token auf diesem Gerät gespeichert.');
    render();
    return;
  }

  if (e.target.id === 'slotsForm') {
    try {
      if (!isAdminMode()) throw Error('Keine Verwaltungsberechtigung.');
      const f = new FormData(e.target);
      const parse = (s) =>
        s
          .trim()
          .split(/[\n,]+/)
          .map((x) => x.trim())
          .filter(Boolean)
          .map((x) => {
            const m = x.match(/^(\d\d:\d\d)-(\d\d:\d\d)$/);
            if (!m || mins(m[1]) >= mins(m[2])) throw Error('Ungültiger Slot: ' + x);
            return [m[1], m[2]];
          });

      const summer = parse(f.get('summer'));
      const winter = parse(f.get('winter'));

      for (const a of [summer, winter]) {
        for (let i = 1; i < a.length; i++) {
          if (mins(a[i][0]) < mins(a[i - 1][1])) throw Error('Slots überschneiden sich.');
        }
      }

      const nextSettings = { ...settings, summer, winter };
      notify('Speichere Zeitslots ...');
      await saveRepoJson('settings.json', nextSettings, 'Zeitslots aktualisiert');
      settings = nextSettings;
      notify('Zeitslots dauerhaft gespeichert.');
      render();
    } catch (err) {
      notify(err.message, true);
    }
  }
});

document.querySelectorAll('[data-tab]').forEach((b) => {
  b.onclick = () => {
    tab = b.dataset.tab;
    render();
  };
});

loadAllData(false);

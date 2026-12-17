const CDN = ['https:/', 'www.' + 'gstatic.' + 'com', 'firebasejs', '12.4.0'].join('/');const { initializeApp } = await import(`${CDN}/firebase-app.js`);
const {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  setPersistence,
  browserLocalPersistence
} = await import(`${CDN}/firebase-auth.js`);
const {
  getFirestore,
  doc,
  collection,
  onSnapshot,
  setDoc,
  deleteDoc,
  getDoc
} = await import(`${CDN}/firebase-firestore.js`);

const {
  TEAM,
  DEFAULT,
  mins,
  clock,
  summer,
  officialMatches,
  conflicts,
  validate
} = await import('./logic.mjs');


const MASTER_UID = '6qH3sJiqGQaCtO943YHaTZQe7ov2';

const firebaseConfig = {
  apiKey: "AIzaSyCrL2dTFXBTEVqm2zqf04siKWKvDwMIp-I",
  authDomain: "trainingsplaner-a3f4f." + "firebaseapp.com",
  projectId: "trainingsplaner-a3f4f",
  storageBucket: "trainingsplaner-a3f4f.firebasestorage.app",
  messagingSenderId: "416839881426",
  appId: "1:416839881426:web:4e15ce56c8198c6125930b"
};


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

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
setPersistence(auth, browserLocalPersistence).catch(console.warn);

let user = null;
let userName = '';
let isAdmin = false;
let settings = {};
let games = [];
let official = [];
let day = today();
let tab = 'dashboard';
let gameFilter = 'all';
let unsubs = [];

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
    loadOfficialFromGithub(false);
  }
});

async function loadOfficialFromGithub(showFeedback = false) {
  try {
    const res = await fetch(`./spiele-live.json?ts=${Date.now()}`, { cache: 'no-store' });
    const liveJson = res.ok ? await res.json() : { games: [] };
    const rawOfficial = Array.isArray(liveJson?.games) ? liveJson.games : [];
    official = rawOfficial.filter((x) => String(x.status || '').toLowerCase() !== 'abgesetzt');

    const stand = liveJson?.updatedAt
      ? new Date(liveJson.updatedAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })
      : 'lokal';
    const homeCount = official.filter((x) => x.locationType === 'home').length;
    $('syncBadge').textContent = `Stand: ${stand} · ${homeCount} Heim-Ligaspiele`;
    if (showFeedback) notify('FUSSBALL.DE-Daten aktualisiert.');
    if (user) render();
  } catch (err) {
    $('syncBadge').textContent = 'Offline-Modus';
  }
}

$('refreshBtn').onclick = () => loadOfficialFromGithub(true);
loadOfficialFromGithub(false);

onAuthStateChanged(auth, async (u) => {
  unsubs.forEach((fn) => fn());
  unsubs = [];
  user = u;
  $('login').hidden = !!u;
  $('logoutBtn').hidden = !u;
  $('app').hidden = true;

  if (!u) return;

  try {
    let profileName = u.displayName || '';
    let isMaster = u.uid === MASTER_UID;
    let isActive = isMaster;

    const userSnap = await getDoc(doc(db, 'users', u.uid));
    if (userSnap.exists()) {
      const p = userSnap.data();
      profileName = p.name || profileName;
      isActive = isActive || p.active === true;
    }

    if (!isActive) {
      notify('Dein Trainer-Konto ist noch nicht freigeschaltet.', true);
      return;
    }

    if (!profileName) {
      const prefix = String(u.email || '').split('@')[0];
      profileName = prefix.charAt(0).toUpperCase() + prefix.slice(1);
    }

    userName = profileName;
    isAdmin = isMaster;
    $('app').hidden = false;
    notify('');

    unsubs.push(
      onSnapshot(collection(db, 'spielplaner_games'), (snap) => {
        games = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        render();
      }, (err) => notify('Fehler beim Laden der Testspiele: ' + err.message, true))
    );

    unsubs.push(
      onSnapshot(doc(db, 'spielplaner_settings', 'slots'), (snap) => {
        settings = snap.exists() ? snap.data() : {};
        render();
      }, (err) => notify('Fehler bei Einstellungen: ' + err.message, true))
    );
  } catch (err) {
    notify('Anmeldefehler: ' + err.message, true);
  }
});

$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  try {
    await signInWithEmailAndPassword(auth, String(f.get('email')).trim(), String(f.get('password')));
    notify('');
  } catch (err) {
    notify('Anmeldung fehlgeschlagen: E-Mail oder Passwort prüfen.', true);
  }
});

$('logoutBtn').onclick = async () => {
  await signOut(auth);
  notify('Erfolgreich abgemeldet.');
};

const dayGames = (d) => games.filter((x) => x.date === d);
const dayOfficial = (d) => official.filter((x) => x.date === d);

function buildCard(g) {
  const isOfficial = !!g.imported;
  const isOwner = !isOfficial && g.creatorUid === user?.uid;
  const canEdit = !isOfficial && (isAdmin || (isOwner && g.status === 'red'));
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
  if (canEdit) {
    actions.push(el('button', { type: 'button', 'data-edit': g.id, text: 'Bearbeiten' }));
    actions.push(el('button', { type: 'button', 'data-delete': g.id, text: 'Löschen' }));
  }
  if (!isOfficial && isAdmin) {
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
        el('button', { type: 'button', className: 'card', 'data-jump': 'red', style: 'text-align:left;' }, [
          'Offene Testspiele',
          el('br'),
          el('strong', { text: String(games.filter((g) => g.status === 'red').length) })
        ]),
        el('button', { type: 'button', className: 'card', 'data-jump': 'green', style: 'text-align:left;' }, [
          'DFBnet bestätigt',
          el('br'),
          el('strong', { text: String(games.filter((g) => g.status === 'green').length) })
        ]),
        el('button', { type: 'button', className: 'card', 'data-jump': 'official', style: 'text-align:left;' }, [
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
    view.appendChild(el('h2', { text: 'Spiele' }));
    view.appendChild(
      el('div', { className: 'row', style: 'flex-wrap:wrap;margin-bottom:0.75rem;' }, [
        el('button', { type: 'button', 'data-filter': 'all', className: gameFilter === 'all' ? 'active' : '', text: 'Alle' }),
        el('button', { type: 'button', 'data-filter': 'red', className: gameFilter === 'red' ? 'active' : '', text: 'Offen (Rot)' }),
        el('button', { type: 'button', 'data-filter': 'green', className: gameFilter === 'green' ? 'active' : '', text: 'DFBnet (Grün)' }),
        el('button', { type: 'button', 'data-filter': 'official', className: gameFilter === 'official' ? 'active' : '', text: 'Heim-Ligaspiele' })
      ])
    );
    view.appendChild(el('p', {}, [el('button', { type: 'button', 'data-new': '', text: '+ Testspiel anlegen' })]));

    let allGames = [...games, ...homeOfficial.map((x) => ({ ...x, imported: true }))];
    if (gameFilter === 'red') allGames = allGames.filter((g) => !g.imported && g.status === 'red');
    if (gameFilter === 'green') allGames = allGames.filter((g) => !g.imported && g.status === 'green');
    if (gameFilter === 'official') allGames = allGames.filter((g) => !!g.imported);

    allGames.sort((a, b) => (a.date + (a.kickoff || a.time || '')).localeCompare(b.date + (b.kickoff || b.time || '')));
    if (!allGames.length) view.appendChild(el('p', { text: 'Keine Spiele in dieser Auswahl.' }));
    else allGames.forEach((g) => view.appendChild(buildCard(g)));
  }

  if (tab === 'admin') {
    view.appendChild(el('h2', { text: 'Konto & Verwaltung' }));
    view.appendChild(
      el('div', { className: 'card' }, [
        el('h3', { text: 'Dein Trainer-Profil' }),
        el('p', { text: `Angemeldet als: ${userName} (${user?.email || ''})` }),
        el('p', { text: `Berechtigung: ${isAdmin ? 'Master / Admin' : 'Trainer'}` })
      ])
    );

    if (isAdmin) {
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
          el('h3', { text: 'Zeitslots verwalten' }),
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

  if (!place) return;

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
    sel.appendChild(el('option', { value: '', disabled: true, selected: !g.start, text: '-- Bitte Zeitslot wählen --' }));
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

  const savedTeam = localStorage.getItem(`vfr-team-${user?.uid}`) || '';
  const selectedTeam = g.teamId || savedTeam;

  const teamSel = f.elements.team;
  teamSel.innerHTML = '';
  teamSel.appendChild(el('option', { value: '', disabled: true, selected: !selectedTeam, text: '-- Bitte Mannschaft wählen --' }));
  Object.entries(TEAM).forEach(([k, label]) =>
    teamSel.appendChild(el('option', { value: k, selected: selectedTeam === k, text: label }))
  );

  f.elements.opponent.value = g.opponent || '';
  f.elements.creatorName.value = g.creatorName || userName;
  f.elements.place.value = g.place || preset.split('|').at(0) || '';
  f.elements.referee.value = g.id ? (g.referee ? 'yes' : 'no') : '';
  extra(g);

  if (preset) {
    const parts = preset.split('|');
    const a = parts.at(1);
    const b = parts.at(2);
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
    creatorUid: old?.creatorUid || user.uid,
    creatorName: old?.creatorName || userName,
    createdAt: old?.createdAt || new Date().toISOString(),
    status: old?.status || 'red'
  };

  if (g.place !== 'extern') {
    const slotParts = f.slot.split('|');
    g.start = slotParts.at(0);
    g.end = slotParts.at(1);
    g.kickoff = clock(mins(g.start) + 60);
  }

  try {
    if (old && !isAdmin && (old.creatorUid !== user.uid || old.status === 'green')) {
      throw Error('Keine Bearbeitungsrechte für dieses Spiel.');
    }

    validate(
      g,
      games.filter((x) => x.date === g.date && x.id !== g.id),
      dayOfficial(g.date)
    );

    await setDoc(doc(db, 'spielplaner_games', g.id), g);
    localStorage.setItem(`vfr-team-${user.uid}`, g.teamId);
    $('dialog').close();
    notify('Testspiel gespeichert!');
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

    if (b.dataset.jump) {
      gameFilter = b.dataset.jump;
      tab = 'games';
      render();
    }

    if (b.dataset.filter) {
      gameFilter = b.dataset.filter;
      render();
    }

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
      if (!isAdmin && (g.creatorUid !== user.uid || g.status === 'green')) throw Error('Keine Löschberechtigung.');
      await deleteDoc(doc(db, 'spielplaner_games', g.id));
      notify('Testspiel gelöscht.');
    }

    if (b.dataset.status) {
      if (!isAdmin) throw Error('Nur für Admins möglich.');
      const target = games.find((x) => x.id === b.dataset.status);
      if (!target) return;
      const nextStatus = target.status === 'green' ? 'red' : 'green';
      await setDoc(doc(db, 'spielplaner_games', target.id), { status: nextStatus }, { merge: true });
      notify(nextStatus === 'green' ? 'Als DFBnet-bestätigt markiert.' : 'Status auf Rot zurückgesetzt.');
    }

    if (b.dataset.mode) {
      if (!isAdmin) throw Error('Nur für Admins möglich.');
      const overrides = { ...(settings.overrides || {}) };
      if (b.dataset.mode === 'auto') delete overrides[day];
      else overrides[day] = b.dataset.mode;
      await setDoc(doc(db, 'spielplaner_settings', 'slots'), { ...settings, overrides }, { merge: true });
      notify('Tages-Modus gespeichert.');
    }
  } catch (err) {
    notify(err.message, true);
  }
});

$('view').addEventListener('submit', async (e) => {
  if (e.target.id !== 'slotsForm') return;
  e.preventDefault();
  try {
    if (!isAdmin) throw Error('Keine Verwaltungsberechtigung.');
    const f = new FormData(e.target);
    const parse = (s) =>
      s
        .trim()
        .split(/[\n,]+/)
        .map((x) => x.trim())
        .filter(Boolean)
        .map((x) => {
          const hit = x.match(/^(\d\d:\d\d)-(\d\d:\d\d)$/);
          if (!hit) throw Error('Ungültiger Slot: ' + x);
          const startStr = hit.at(1);
          const endStr = hit.at(2);
          if (mins(startStr) >= mins(endStr)) throw Error('Ungültiger Slot: ' + x);
          return [startStr, endStr];
        });

    const summer = parse(f.get('summer'));
    const winter = parse(f.get('winter'));

    for (const arr of [summer, winter]) {
      for (let i = 1; i < arr.length; i++) {
        const prev = arr.at(i - 1);
        const curr = arr.at(i);
        if (mins(curr.at(0)) < mins(prev.at(1))) throw Error('Slots überschneiden sich.');
      }
    }

    await setDoc(doc(db, 'spielplaner_settings', 'slots'), { ...settings, summer, winter }, { merge: true });
    notify('Zeitslots gespeichert.');
  } catch (err) {
    notify(err.message, true);
  }
});

document.querySelectorAll('[data-tab]').forEach((b) => {
  b.onclick = () => {
    tab = b.dataset.tab;
    render();
  };
});

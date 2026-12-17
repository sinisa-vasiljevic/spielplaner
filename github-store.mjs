const TOKEN_KEY = 'vfr_planer_gh_token_v1';
const ADMIN_KEY = 'vfr_planer_admin_mode_v1';

// Erkennt automatisch deinen GitHub-Namen und den Repo-Namen über die URL
function detectRepo() {
  const host = location.hostname; // z. B. sinisa-vasiljevic.github.io
  const pathParts = location.pathname.split('/').filter(Boolean);
  const owner = host.endsWith('.github.io') ? host.split('.')[0] : 'sinisa-vasiljevic';
  const repo = pathParts[0] || 'vfr-spielplaner';
  return { owner, repo, branch: 'main' };
}

const REPO_INFO = detectRepo();

export const getToken = () => localStorage.getItem(TOKEN_KEY) || '';
export const setToken = (t) => {
  if (t && t.trim()) localStorage.setItem(TOKEN_KEY, t.trim());
  else localStorage.removeItem(TOKEN_KEY);
};

export const isAdminMode = () => localStorage.getItem(ADMIN_KEY) === 'true';
export const setAdminMode = (flag) => localStorage.setItem(ADMIN_KEY, flag ? 'true' : 'false');

function utf8ToB64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function apiUrl(file) {
  return `https://github.com{REPO_INFO.owner}/${REPO_INFO.repo}/contents/${file}`;
}

function headers() {
  return {
    'Accept': 'application/vnd.github+json',
    'Authorization': `Bearer ${getToken()}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json'
  };
}

/**
 * Lädt eine JSON-Datei öffentlich aus dem eigenen Repository (funktioniert ohne Token)
 */
export async function loadPublicJson(file, fallback) {
  try {
    const res = await fetch(`./${file}?ts=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return fallback;
    return await res.json();
  } catch (e) {
    console.warn(`Konnte ${file} nicht laden:`, e);
    return fallback;
  }
}

/**
 * Speichert eine JSON-Datei konfliktfest über die GitHub API im eigenen Repository
 */
export async function saveRepoJson(file, dataObj, commitMessage) {
  const token = getToken();
  if (!token) {
    throw new Error('Kein Vereins-Token hinterlegt. Bitte unter "Verwaltung" eintragen.');
  }

  let sha = '';
  const checkRes = await fetch(`${apiUrl(file)}?ref=${REPO_INFO.branch}&ts=${Date.now()}`, {
    headers: headers(),
    cache: 'no-store'
  });

  if (checkRes.ok) {
    const current = await checkRes.json();
    sha = current.sha || '';
  } else if (checkRes.status !== 404) {
    throw new Error(`GitHub Lesefehler HTTP ${checkRes.status}`);
  }

  const payload = {
    ...dataObj,
    updatedAt: new Date().toISOString()
  };

  const body = {
    message: commitMessage,
    content: utf8ToB64(JSON.stringify(payload, null, 2) + '\n'),
    branch: REPO_INFO.branch
  };
  if (sha) body.sha = sha;

  const putRes = await fetch(apiUrl(file), {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify(body)
  });

  if (!putRes.ok) {
    const errText = await putRes.text();
    throw new Error(`GitHub Speicherfehler HTTP ${putRes.status}: ${errText.slice(0, 140)}`);
  }

  return payload;
}

/**
 * Übersetzt die lokale ./spiele-live.json in das Format für logic.mjs
 */
export function parseLocalOfficialGames(liveJson) {
  const games = Array.isArray(liveJson?.games) ? liveJson.games : [];
  const result = [];

  for (const raw of games) {
    if (String(raw.status || '').toLowerCase() === 'abgesetzt') continue;
    if (raw.locationType !== 'home') continue;

    const s = `${raw.surface || ''} ${raw.pitch || ''}`.toLowerCase();
    const place = s.includes('kunstrasen') ? 'kunstrasen' : s.includes('rasen') ? 'rasen' : '';

    const labelRaw = String(raw.label || raw.teamId || '').trim();
    const teamMatch = labelRaw.match(/u\s*1[1-9]/i);
    const team = (/herren/i.test(labelRaw) || raw.teamId === 'vh')
      ? 'Herren'
      : (teamMatch ? teamMatch[0].toUpperCase().replace(/\s+/g, '') : labelRaw);

    result.push({
      id: raw.id,
      date: raw.date,
      team,
      opponent: raw.opponent || (raw.club === 'sgv' ? 'SGV Heimspiel' : 'Unbekannt'),
      kickoff: raw.time,
      place,
      home: true,
      sgvHerren: raw.club === 'sgv'
    });
  }

  return result;
}

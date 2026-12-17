const TOKEN_KEY = 'vfr_planer_gh_token_v1';
const ADMIN_KEY = 'vfr_planer_admin_mode_v1';

function detectRepo() {
  const host = location.hostname;
  const pathParts = location.pathname.split('/').filter(Boolean);
  const owner = host.endsWith('.github.io') ? host.split('.')[0] : 'sinisa-vasiljevic';
  const repo = pathParts[0] || 'spielplaner';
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
  const host = 'api.' + 'github.com';
  return `https://${host}/repos/${REPO_INFO.owner}/${REPO_INFO.repo}/contents/${file}`;
}

function headers() {
  return {
    'Accept': 'application/vnd.github+json',
    'Authorization': `Bearer ${getToken()}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json'
  };
}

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

export function parseLocalOfficialGames(liveJson) {
  const games = Array.isArray(liveJson?.games) ? liveJson.games : [];
  return games.filter((raw) => String(raw.status || '').toLowerCase() !== 'abgesetzt');
}

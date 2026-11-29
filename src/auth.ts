/**
 * Inloggen bij Magister — zonder dat deze app ooit je wachtwoord ziet.
 *
 * Hoe het werkt (OAuth 2.0 / OpenID Connect met PKCE):
 *  1. We openen de ÉCHTE inlogpagina van Magister (accounts.magister.net) in
 *     een Chrome Custom Tab. Dat is je gewone browser, niet een WebView van
 *     deze app: de app kan niet meekijken of meetypen in dat venster.
 *  2. Je logt daar zelf in (inclusief schoolaccount / Microsoft / 2FA).
 *  3. Magister stuurt de browser terug naar m6loapp://oauth2redirect/ met een
 *     eenmalige "code". Alleen die code komt bij deze app aan.
 *  4. De app ruilt die code (plus een geheim dat alleen hij kent: de PKCE
 *     verifier) bij Magister in voor tokens.
 *
 * Opslag: alleen de refresh token en je schoolnaam worden bewaard, in
 * expo-secure-store (versleuteld met de Android Keystore). De access token
 * staat alleen in het geheugen. Er is geen server: alles gaat rechtstreeks
 * van je telefoon naar *.magister.net.
 */
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';

const AUTHORIZE_URL = 'https://accounts.magister.net/connect/authorize';
const TOKEN_URL = 'https://accounts.magister.net/connect/token';
// Dit is de client van de officiële Magister-app. Magister heeft geen
// openbare API voor eigen apps, dus alle wrappers gebruiken deze.
const CLIENT_ID = 'M6LOAPP';
const REDIRECT_URI = 'm6loapp://oauth2redirect/';
const SCOPE = 'openid profile offline_access magister.mobile magister.ecs';

const KEY_REFRESH = 'magister.refresh_token';
const KEY_SCHOOL = 'magister.school_host';

export type Session = {
  schoolHost: string; // bv. "mijnschool.magister.net"
  accessToken: string;
  expiresAt: number; // ms sinds epoch
  refreshToken: string;
};

/** Willekeurige string uit de "unreserved" tekens van RFC 7636. */
function randomString(length: number): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const bytes = Crypto.getRandomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) out += alphabet[bytes[i] & 63];
  return out;
}

function base64ToBase64Url(b64: string): string {
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** "mijnschool", "mijnschool.magister.net" of een hele URL → "mijnschool.magister.net" */
export function normalizeSchool(input: string): string | null {
  let s = input.trim().toLowerCase();
  s = s.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  s = s.replace(/\.magister\.net$/, '');
  if (!/^[a-z0-9-]+$/.test(s)) return null;
  return `${s}.magister.net`;
}

/** Bestaat deze school bij Magister? (Een onbekende naam geeft een DNS-fout.) */
export async function schoolExists(host: string): Promise<boolean> {
  try {
    const res = await fetch(`https://${host}/oidc_config.js`, { method: 'GET' });
    return res.ok;
  } catch {
    return false;
  }
}

function parseRedirect(url: string): Record<string, string> {
  // Bij response_type "code id_token" staan de waarden in het #fragment.
  const idx = url.search(/[#?]/);
  const params: Record<string, string> = {};
  if (idx < 0) return params;
  for (const part of url.slice(idx + 1).split(/[&#?]/)) {
    if (!part) continue;
    const [k, v = ''] = part.split('=');
    params[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' '));
  }
  return params;
}

async function tokenRequest(body: Record<string, string>) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: Object.entries(body)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('&'),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) {
    throw new Error(json.error_description || json.error || `Token-aanvraag mislukt (${res.status})`);
  }
  return json as { access_token: string; refresh_token?: string; expires_in?: number };
}

async function saveSession(s: Session) {
  await SecureStore.setItemAsync(KEY_REFRESH, s.refreshToken);
  await SecureStore.setItemAsync(KEY_SCHOOL, s.schoolHost);
}

/** Open de officiële Magister-inlogpagina en geef een sessie terug. */
export async function login(schoolHost: string): Promise<Session> {
  const verifier = randomString(64);
  const challenge = base64ToBase64Url(
    await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
      encoding: Crypto.CryptoEncoding.BASE64,
    }),
  );
  const state = randomString(32);
  const nonce = randomString(32);

  const query: Record<string, string> = {
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    response_type: 'code id_token',
    scope: SCOPE,
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    acr_values: `tenant:${schoolHost}`, // kiest je school alvast op de inlogpagina
    prompt: 'select_account',
  };
  const url =
    AUTHORIZE_URL +
    '?' +
    Object.entries(query)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('&');

  const result = await WebBrowser.openAuthSessionAsync(url, REDIRECT_URI);
  if (result.type !== 'success') throw new Error('Inloggen geannuleerd');

  const params = parseRedirect(result.url);
  if (params.error) throw new Error(params.error_description || params.error);
  if (params.state !== state) throw new Error('Ongeldige state (mogelijk onderschept), probeer opnieuw');
  if (!params.code) throw new Error('Geen code ontvangen van Magister');

  const tok = await tokenRequest({
    grant_type: 'authorization_code',
    code: params.code,
    redirect_uri: REDIRECT_URI,
    client_id: CLIENT_ID,
    code_verifier: verifier,
  });
  if (!tok.refresh_token) throw new Error('Magister gaf geen refresh token terug');

  const session: Session = {
    schoolHost,
    accessToken: tok.access_token,
    expiresAt: Date.now() + (tok.expires_in ?? 3600) * 1000,
    refreshToken: tok.refresh_token,
  };
  await saveSession(session);
  return session;
}

async function refresh(schoolHost: string, refreshToken: string): Promise<Session> {
  const tok = await tokenRequest({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: CLIENT_ID,
  });
  const session: Session = {
    schoolHost,
    accessToken: tok.access_token,
    expiresAt: Date.now() + (tok.expires_in ?? 3600) * 1000,
    // Magister roteert refresh tokens: altijd de nieuwste bewaren.
    refreshToken: tok.refresh_token ?? refreshToken,
  };
  await saveSession(session);
  return session;
}

/** Herstel een eerdere sessie bij het opstarten (null = opnieuw inloggen). */
export async function restoreSession(): Promise<Session | null> {
  const [rt, host] = await Promise.all([
    SecureStore.getItemAsync(KEY_REFRESH),
    SecureStore.getItemAsync(KEY_SCHOOL),
  ]);
  if (!rt || !host) return null;
  try {
    return await refresh(host, rt);
  } catch {
    return null;
  }
}

/** Geeft een geldige sessie terug, ververst de access token als die bijna verloopt. */
export async function ensureFresh(s: Session): Promise<Session> {
  if (Date.now() < s.expiresAt - 60_000) return s;
  return refresh(s.schoolHost, s.refreshToken);
}

export async function lastSchool(): Promise<string | null> {
  return SecureStore.getItemAsync(KEY_SCHOOL);
}

export async function logout() {
  await SecureStore.deleteItemAsync(KEY_REFRESH);
}

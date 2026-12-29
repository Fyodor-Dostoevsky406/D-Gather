// Decide qué puede leerse. Todo lo que devuelva ok:false se queda en el PC.
export const BROWSERS = new Set(['chrome', 'msedge', 'brave', 'firefox', 'opera', 'vivaldi', 'chromium']);

export const DEFAULT_APPS = [
  // Chats y correo
  'discord', 'whatsapp', 'whatsapp.root', 'telegram', 'signal', 'slack', 'teams', 'ms-teams', 'skype',
  'messenger', 'zoom', 'outlook', 'olk', 'hxoutlook', 'thunderbird', 'claude',
  // Contraseñas y credenciales
  'keepass', 'keepassxc', 'bitwarden', '1password', 'lastpass', 'dashlane', 'credentialuibroker',
  'consent', 'lockapp', 'logonui',
  // Consolas y escritorios remotos: suelen mostrar claves
  'windowsterminal', 'cmd', 'powershell', 'pwsh', 'conhost', 'mstsc',
];

export const DEFAULT_SITES = [
  'mail.google.com', 'outlook.live.com', 'outlook.office.com', 'outlook.office365.com', 'mail.yahoo.com',
  'mail.proton.me', 'web.whatsapp.com', 'web.telegram.org', 'discord.com', 'messages.google.com',
  'teams.microsoft.com', 'teams.live.com', 'app.slack.com', 'messenger.com', 'facebook.com/messages',
  'instagram.com/direct', 'x.com/messages', 'linkedin.com/messaging', 'reddit.com/message',
  'reddit.com/chat', 'chat.reddit.com', 'claude.ai', 'chatgpt.com', 'gemini.google.com',
  'accounts.google.com', 'myaccount.google.com', 'passwords.google.com', 'login.microsoftonline.com',
  'login.live.com', 'account.microsoft.com', 'paypal.com', 'stripe.com', 'wise.com', 'binance.com',
  'coinbase.com', 'vault.bitwarden.com', 'my.1password.com', 'platform.claude.com',
];

// Los bancos no caben en una lista: se reconocen por palabras habituales en el dominio.
const BANK = /(^|[.-])[a-z]*(banco|banca|banking|bank|banc|bbva|santander|caixa|davivienda|nequi|bcp|interbank|banorte|banamex|bancomer|itau|brubank|uala|mercadopago)[a-z]*([.-]|$)/;
const LOCAL = /^(localhost|.*\.local|.*\.localhost|.*\.lan|.*\.internal|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[)/;
const SIGN_IN = /(^|\/)(login|signin|sign-in|log-in|logon|checkout|payment|payments|pago|pagos|billing|password|reset-password|2fa|mfa|oauth|oauth2)(\/|$)/i;

export function siteMatches(entry, host, path = '/') {
  const clean = String(entry).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
  if (!clean.includes('.')) return false;
  const cut = clean.indexOf('/');
  const domain = cut < 0 ? clean : clean.slice(0, cut);
  const prefix = cut < 0 ? '' : clean.slice(cut);
  const h = host.toLowerCase().replace(/^www\./, '');
  if (h !== domain && !h.endsWith('.' + domain)) return false;
  const p = path.toLowerCase();
  return !prefix || p === prefix || p.startsWith(prefix + '/');
}

export function urlVerdict(url, sites = DEFAULT_SITES) {
  let u;
  try { u = new URL(url); } catch { return { ok: false, reason: 'direccion' }; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { ok: false, reason: 'interna' };
  const host = u.hostname.toLowerCase();
  if (LOCAL.test(host)) return { ok: false, reason: 'red-local' };
  if (sites.some((s) => siteMatches(s, host, u.pathname))) return { ok: false, reason: 'excluida' };
  if (BANK.test(host)) return { ok: false, reason: 'banco' };
  if (SIGN_IN.test(u.pathname)) return { ok: false, reason: 'acceso' };
  return { ok: true, reason: '' };
}

export function appVerdict(win, apps = DEFAULT_APPS) {
  if (win.secret) return { ok: false, reason: 'contrasena' };
  const proc = String(win.proc || '').toLowerCase();
  if (!proc) return { ok: false, reason: 'desconocida' };
  if (apps.some((a) => String(a).trim().toLowerCase().replace(/\.exe$/, '') === proc)) return { ok: false, reason: 'excluida' };
  return { ok: true, reason: '' };
}

// Quita de la dirección lo que puede identificar o abrir una sesión.
const KEEP = new Set(['v', 'id', 'q', 'p', 'list', 'page', 'curid', 'title']);
export function cleanUrl(url) {
  const u = new URL(url);
  u.username = ''; u.password = ''; u.hash = '';
  for (const k of [...u.searchParams.keys()]) if (!KEEP.has(k)) u.searchParams.delete(k);
  return u.toString();
}

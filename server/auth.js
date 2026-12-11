import crypto from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';

export const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';

// Segredo da sessão própria. Sem JWT_SECRET no ambiente, gera um efêmero:
// funciona, mas todo restart desloga todo mundo. Em produção, defina.
let jwtSecret = process.env.JWT_SECRET || '';
if (!jwtSecret) {
  jwtSecret = crypto.randomBytes(32).toString('hex');
  console.warn('[auth] JWT_SECRET não definido — usando segredo efêmero (sessões caem a cada restart).');
}

const SESSION_COOKIE = 'ce_session';
const SESSION_DAYS = 30;

const b64url = (buf) => Buffer.from(buf).toString('base64url');

function signJwt(payload) {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', jwtSecret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

function verifyJwt(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = crypto.createHmac('sha256', jwtSecret).update(`${header}.${body}`).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload.sub || !payload.exp || payload.exp * 1000 < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function isHttps(req) {
  return req.secure || req.headers['x-forwarded-proto'] === 'https' || process.env.NODE_ENV === 'production';
}

export function setSessionCookie(req, res, user) {
  const now = Math.floor(Date.now() / 1000);
  const token = signJwt({
    sub: user.id,
    email: user.email,
    name: user.nome || null,
    iat: now,
    exp: now + SESSION_DAYS * 24 * 60 * 60,
  });
  const attrs = [
    `${SESSION_COOKIE}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_DAYS * 24 * 60 * 60}`,
  ];
  if (isHttps(req)) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function clearSessionCookie(req, res) {
  const attrs = [`${SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (isHttps(req)) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

/** Middleware: exige sessão válida; popula req.user = { id, email, nome }. */
export function requireAuth(req, res, next) {
  const payload = verifyJwt(parseCookies(req)[SESSION_COOKIE]);
  if (!payload) return res.status(401).json({ error: 'Não autenticado. Faça login com o Google.' });
  req.user = { id: payload.sub, email: payload.email, nome: payload.name };
  next();
}

const googleClient = GOOGLE_CLIENT_ID ? new OAuth2Client(GOOGLE_CLIENT_ID) : null;

/**
 * Verifica o ID token do Google (assinatura + audiência + expiração).
 * Retorna { sub, email, nome, foto } ou lança erro com .status.
 * `verifier` é injetável para teste.
 */
export async function verifyGoogleCredential(credential, verifier) {
  if (!GOOGLE_CLIENT_ID && !verifier) {
    throw Object.assign(new Error('Login com Google não configurado no servidor (GOOGLE_CLIENT_ID).'), { status: 503 });
  }
  if (!credential || typeof credential !== 'string') {
    throw Object.assign(new Error('Credencial do Google ausente.'), { status: 400 });
  }
  let payload;
  try {
    if (verifier) {
      payload = await verifier(credential);
    } else {
      const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: GOOGLE_CLIENT_ID });
      payload = ticket.getPayload();
    }
  } catch {
    throw Object.assign(new Error('Token do Google inválido ou expirado.'), { status: 401 });
  }
  if (!payload?.email || payload.email_verified === false) {
    throw Object.assign(new Error('Conta Google sem e-mail verificado.'), { status: 401 });
  }
  return {
    sub: payload.sub,
    email: payload.email.toLowerCase(),
    nome: payload.name || null,
    foto: payload.picture || null,
  };
}

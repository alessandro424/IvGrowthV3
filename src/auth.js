// Autenticación: contraseñas con scrypt y cookie de sesión firmada (HMAC).
import crypto from 'node:crypto';
import { db } from './db.js';
import { config } from './config.js';

const COOKIE = 'ivg_session';
const SESSION_DAYS = 14;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPassword(password, stored) {
  const [alg, saltHex, hashHex] = String(stored).split('$');
  if (alg !== 'scrypt' || !saltHex || !hashHex) return false;
  const hash = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), 64);
  const expected = Buffer.from(hashHex, 'hex');
  return expected.length === hash.length && crypto.timingSafeEqual(expected, hash);
}

export function randomPassword() {
  // 14 caracteres legibles, sin ambiguos (0/O, 1/l).
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(14);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', config.sessionSecret).update(body).digest('base64url');
  return `${body}.${mac}`;
}

function unsign(token) {
  const [body, mac] = String(token || '').split('.');
  if (!body || !mac) return null;
  const expected = crypto.createHmac('sha256', config.sessionSecret).update(body).digest('base64url');
  if (expected.length !== mac.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(mac))) return null;
  try { return JSON.parse(Buffer.from(body, 'base64url').toString()); } catch { return null; }
}

export function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function sessionCookie(userId) {
  const exp = Date.now() + SESSION_DAYS * 86400e3;
  const token = sign({ uid: userId, exp });
  const secure = config.production ? '; Secure' : '';
  return `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}${secure}`;
}

export function clearCookie() {
  return `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
}

export function currentUser(req) {
  const payload = unsign(parseCookies(req)[COOKIE]);
  if (!payload || payload.exp < Date.now()) return null;
  const user = db.prepare('SELECT id, email, name, role, bdr_id, active FROM users WHERE id = ?').get(payload.uid);
  return user && user.active ? user : null;
}

// Límite simple de intentos de login por IP (en memoria).
const attempts = new Map();
export function loginAllowed(ip) {
  const now = Date.now();
  const list = (attempts.get(ip) || []).filter((t) => now - t < 15 * 60e3);
  attempts.set(ip, list);
  return list.length < 10;
}
export function recordFailedLogin(ip) {
  attempts.set(ip, [...(attempts.get(ip) || []), Date.now()]);
}

export function login(email, password) {
  const user = db.prepare('SELECT * FROM users WHERE lower(email) = lower(?)').get(String(email || '').trim());
  if (!user || !user.active || !verifyPassword(String(password || ''), user.password_hash)) return null;
  db.prepare("UPDATE users SET last_login = datetime('now') WHERE id = ?").run(user.id);
  return user;
}

// Crea los accesos iniciales (admin y, si se define, BDR) desde las variables de entorno.
// Nunca modifica un usuario que ya exista: su contraseña y su rol se gestionan en la app.
export function bootstrapUsers() {
  const exists = (email) => db.prepare('SELECT 1 FROM users WHERE lower(email) = ?').get(email);
  const { password, name } = config.admin;
  const email = config.admin.email?.trim().toLowerCase();
  if (email && password) {
    if (!exists(email)) {
      db.prepare("INSERT INTO users(email, name, role, password_hash) VALUES(?, ?, 'admin', ?)").run(email, name, hashPassword(password));
      console.log(`[auth] Administrador inicial creado: ${email}`);
    }
  } else if (!db.prepare("SELECT 1 FROM users WHERE role = 'admin'").get()) {
    console.warn('[auth] No hay administradores. Define ADMIN_EMAIL y ADMIN_PASSWORD o ejecuta npm run create-admin.');
  }

  const b = config.bdrUser;
  if (b.email && b.password && !exists(b.email)) {
    const bdr = db.prepare('SELECT id, name FROM bdrs WHERE lower(email) = ?').get(b.link || b.email);
    if (!bdr) return console.warn('[auth] Usuario BDR no creado: BDR_LINK no coincide con el email de ningún BDR.');
    db.prepare("INSERT INTO users(email, name, role, password_hash, bdr_id) VALUES(?, ?, 'bdr', ?, ?)").run(b.email, bdr.name, hashPassword(b.password), bdr.id);
    console.log(`[auth] Usuario BDR inicial creado: ${b.email} (métricas de ${bdr.name})`);
  }
}

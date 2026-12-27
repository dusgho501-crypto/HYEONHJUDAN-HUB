import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { getSql, ensureBoardTables } from "../viewer-board/db.js";

const scryptAsync = promisify(scrypt);
const SESSION_COOKIE = "hyeonju_viewer_session";
const SESSION_DAYS = 30;

function secret() {
  return process.env.DATABASE_URL;
}

function hashToken(value) {
  return createHmac("sha256", secret()).update(value).digest("hex");
}

export function hashVerificationCode(code) {
  return hashToken(code);
}

export function generateVerificationCode() {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let code = "";

  for (let i = 0; i < 8; i += 1) {
    code += alphabet[randomInt(alphabet.length)];
  }

  return code;
}

export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const derived = await scryptAsync(password, salt, 64);

  return {
    salt,
    hash: Buffer.from(derived).toString("hex"),
  };
}

export async function verifyPassword(password, salt, storedHash) {
  const derived = await scryptAsync(password, salt, 64);
  const actual = Buffer.from(derived);
  const expected = Buffer.from(storedHash, "hex");

  return actual.length === expected.length &&
    timingSafeEqual(actual, expected);
}

export function verifyCodeHash(code, storedHash) {
  const actual = Buffer.from(hashVerificationCode(code), "hex");
  const expected = Buffer.from(storedHash, "hex");

  return actual.length === expected.length &&
    timingSafeEqual(actual, expected);
}

export async function createSession(memberId) {
  await ensureBoardTables();

  const sql = getSql();
  const token = randomBytes(32).toString("hex");
  const tokenHash = hashToken(token);

  await sql`
    INSERT INTO viewer_sessions (token_hash, member_id, expires_at)
    VALUES (
      ${tokenHash},
      ${memberId},
      NOW() + (${SESSION_DAYS} * INTERVAL '1 day')
    )
  `;

  return token;
}

export async function getSessionMember(request) {
  await ensureBoardTables();

  const cookieHeader = request.headers.get("cookie") || "";
  const cookie = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`));

  if (!cookie) return null;

  const token = cookie.slice(SESSION_COOKIE.length + 1);
  if (!/^[a-f0-9]{64}$/i.test(token)) return null;

  const sql = getSql();
  const tokenHash = hashToken(token);

  const rows = await sql`
    SELECT m.id, m.email, m.nickname, m.status
    FROM viewer_sessions s
    JOIN viewer_members m ON m.id = s.member_id
    WHERE s.token_hash = ${tokenHash}
      AND s.expires_at > NOW()
      AND m.status = 'active'
    LIMIT 1
  `;

  return rows[0] || null;
}

export async function deleteSession(request) {
  await ensureBoardTables();

  const cookieHeader = request.headers.get("cookie") || "";
  const cookie = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`));

  if (!cookie) return;

  const token = cookie.slice(SESSION_COOKIE.length + 1);
  if (!/^[a-f0-9]{64}$/i.test(token)) return;

  const sql = getSql();
  await sql`
    DELETE FROM viewer_sessions
    WHERE token_hash = ${hashToken(token)}
  `;
}

export function sessionCookie(token) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";

  return `${SESSION_COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_DAYS * 24 * 60 * 60}${secure}`;
}

export function clearSessionCookie() {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";

  return `${SESSION_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secure}`;
}

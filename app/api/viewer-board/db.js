import { neon } from "@neondatabase/serverless";
import { createHmac, timingSafeEqual } from "node:crypto";

const databaseUrl = process.env.DATABASE_URL;
const sql = databaseUrl ? neon(databaseUrl) : null;

let schemaPromise;

export function getSql() {
  if (!sql) throw new Error("DATABASE_URL이 설정되지 않았습니다.");
  return sql;
}

export async function ensureBoardTables() {
  if (!sql) throw new Error("DATABASE_URL이 설정되지 않았습니다.");

  if (!schemaPromise) {
    schemaPromise = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS viewer_members (
          id BIGSERIAL PRIMARY KEY,
          email VARCHAR(254) NOT NULL,
          nickname VARCHAR(40) NOT NULL,
          password_salt VARCHAR(128) NOT NULL,
          password_hash VARCHAR(256) NOT NULL,
          verification_code_hash CHAR(64) NOT NULL,
          status VARCHAR(20) NOT NULL DEFAULT 'active',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE UNIQUE INDEX IF NOT EXISTS viewer_members_email_unique
        ON viewer_members (LOWER(email))
      `;
      await sql`
        CREATE UNIQUE INDEX IF NOT EXISTS viewer_members_nickname_unique
        ON viewer_members (LOWER(nickname))
      `;
      await sql`
        CREATE UNIQUE INDEX IF NOT EXISTS viewer_members_code_unique
        ON viewer_members (verification_code_hash)
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS viewer_sessions (
          token_hash CHAR(64) PRIMARY KEY,
          member_id BIGINT NOT NULL REFERENCES viewer_members(id) ON DELETE CASCADE,
          expires_at TIMESTAMPTZ NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS viewer_sessions_member_idx
        ON viewer_sessions (member_id)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS viewer_sessions_expiry_idx
        ON viewer_sessions (expires_at)
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS viewer_posts (
          id BIGSERIAL PRIMARY KEY,
          nickname VARCHAR(40) NOT NULL,
          title VARCHAR(100) NOT NULL,
          content TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS viewer_comments (
          id BIGSERIAL PRIMARY KEY,
          post_id BIGINT NOT NULL REFERENCES viewer_posts(id) ON DELETE CASCADE,
          nickname VARCHAR(40) NOT NULL,
          content VARCHAR(1000) NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        ALTER TABLE viewer_posts
        ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb
      `;
      await sql`
        ALTER TABLE viewer_comments
        ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb
      `;

      await sql`
        ALTER TABLE viewer_posts
        ADD COLUMN IF NOT EXISTS user_id BIGINT REFERENCES viewer_members(id) ON DELETE SET NULL
      `;
      await sql`
        ALTER TABLE viewer_comments
        ADD COLUMN IF NOT EXISTS user_id BIGINT REFERENCES viewer_members(id) ON DELETE SET NULL
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS viewer_reports (
          id BIGSERIAL PRIMARY KEY,
          target_type VARCHAR(20) NOT NULL,
          target_id BIGINT NOT NULL,
          reason VARCHAR(500) NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          status VARCHAR(20) NOT NULL DEFAULT 'open'
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS viewer_rate_limits (
          ip_hash CHAR(64) NOT NULL,
          action VARCHAR(30) NOT NULL,
          window_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          request_count INTEGER NOT NULL DEFAULT 1,
          PRIMARY KEY (ip_hash, action)
        )
      `;

      await sql`CREATE INDEX IF NOT EXISTS viewer_posts_created_idx ON viewer_posts (created_at DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS viewer_comments_post_idx ON viewer_comments (post_id, created_at ASC)`;
      await sql`CREATE INDEX IF NOT EXISTS viewer_reports_status_idx ON viewer_reports (status, created_at DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS viewer_posts_user_idx ON viewer_posts (user_id)`;
      await sql`CREATE INDEX IF NOT EXISTS viewer_comments_user_idx ON viewer_comments (user_id)`;
    })().catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }

  await schemaPromise;
}

function clientIp(request) {
  const forwarded = request.headers.get("x-forwarded-for");
  return (
    forwarded?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown"
  ).slice(0, 100);
}

export async function checkRateLimit(request, action, maxRequests) {
  await ensureBoardTables();

  const secret = process.env.BOARD_RATE_LIMIT_SECRET || databaseUrl;
  const ipHash = createHmac("sha256", secret)
    .update(clientIp(request))
    .digest("hex");

  const rows = await sql`
    INSERT INTO viewer_rate_limits
      (ip_hash, action, window_started_at, request_count)
    VALUES (${ipHash}, ${action}, NOW(), 1)
    ON CONFLICT (ip_hash, action) DO UPDATE SET
      request_count = CASE
        WHEN viewer_rate_limits.window_started_at < NOW() - INTERVAL '10 minutes' THEN 1
        ELSE viewer_rate_limits.request_count + 1
      END,
      window_started_at = CASE
        WHEN viewer_rate_limits.window_started_at < NOW() - INTERVAL '10 minutes' THEN NOW()
        ELSE viewer_rate_limits.window_started_at
      END
    RETURNING request_count
  `;

  return Number(rows[0]?.request_count || 0) <= maxRequests;
}

export function adminAuthorized(request) {
  const expected = process.env.BOARD_ADMIN_PASSWORD;
  const supplied = request.headers.get("x-board-admin-password") || "";

  if (!expected || !supplied) return false;

  const a = Buffer.from(expected);
  const b = Buffer.from(supplied);

  return a.length === b.length && timingSafeEqual(a, b);
}

export function validateText(value, maxLength) {
  if (typeof value !== "string") return "";
  return value.replace(/\u0000/g, "").trim().slice(0, maxLength);
}

export function moderationMessage(value) {
  const text = String(value || "");
  const patterns = [
    { regex: /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/, message: "이메일 주소 등 개인정보는 게시할 수 없습니다." },
    { regex: /(?:\+?82[-.\s]?)?0?1[016789][-\s.]?\d{3,4}[-\s.]?\d{4}/, message: "전화번호 등 개인정보는 게시할 수 없습니다." },
    { regex: /\b\d{6}[-\s]?[1-4]\d{6}\b/, message: "주민등록번호 등 민감한 개인정보는 게시할 수 없습니다." },
    { regex: /(씨발|ㅅㅂ|시발|병신|븅신|개새끼|좆같|꺼져|죽어라)/i, message: "욕설이나 공격적인 표현을 수정해 주세요." },
    { regex: /(섹스|강간|성폭행|야동)/i, message: "성적인 표현이 포함된 글은 등록할 수 없습니다." },
  ];

  return patterns.find((item) => item.regex.test(text))?.message || null;
}

export function jsonError(message, status = 400) {
  return Response.json({ ok: false, error: message }, { status });
}

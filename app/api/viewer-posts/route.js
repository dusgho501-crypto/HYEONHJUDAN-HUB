import { ensureBoardTables, getSql, checkRateLimit, adminAuthorized, validateText, moderationMessage, jsonError } from "../viewer-board/db.js";
import { getSessionMember } from "../viewer-auth/auth.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureBoardTables();
    const sql = getSql();
    const posts = await sql`
      SELECT p.id, p.nickname, p.title, p.content, p.attachments, p.created_at,
        COUNT(c.id)::int AS comment_count
      FROM viewer_posts p
      LEFT JOIN viewer_comments c ON c.post_id = p.id
      GROUP BY p.id
      ORDER BY p.created_at DESC
      LIMIT 100
    `;
    return Response.json({ ok: true, posts });
  } catch (error) {
    console.error("Viewer posts GET:", error);
    return jsonError("게시글을 불러오지 못했습니다. 데이터베이스 설정을 확인해 주세요.", 500);
  }
}

export async function POST(request) {
  try {
    const member = await getSessionMember(request);
    if (!member) return jsonError("게시글 작성은 로그인한 회원만 가능합니다.", 401);

    if (!(await checkRateLimit(request, "post", 5))) {
      return jsonError("게시글 작성은 10분에 5회까지 가능합니다.", 429);
    }

    const body = await request.json();
    const attachments = validateAttachments(body.attachments);
    if (attachments === null) return jsonError("첨부파일 정보가 올바르지 않습니다.");

    const title = validateText(body.title, 100);
    const content = validateText(body.content, 5000);

    if (title.length < 2) return jsonError("제목은 2자 이상 입력해 주세요.");
    if (content.length < 2) return jsonError("내용을 2자 이상 입력해 주세요.");

    const blocked = moderationMessage(`${title}\n${content}`);
    if (blocked) return jsonError(blocked, 422);

    await ensureBoardTables();
    const sql = getSql();

    const rows = await sql`
      INSERT INTO viewer_posts (user_id, nickname, title, content, attachments)
      VALUES (
        ${member.id},
        ${member.nickname},
        ${title},
        ${content},
        ${JSON.stringify(attachments)}::jsonb
      )
      RETURNING id, user_id, nickname, title, content, attachments, created_at
    `;

    try {
      const { sendBoardPostNotification } = await import("../viewer-board/push-service.js");
      await sendBoardPostNotification(rows[0]);
    } catch (pushError) {
      console.error("Board notification failed; post was saved:", pushError);
    }

    return Response.json(
      { ok: true, post: { ...rows[0], comment_count: 0 } },
      { status: 201 }
    );
  } catch (error) {
    console.error("Viewer posts POST:", error);
    return jsonError("게시글 등록 중 오류가 발생했습니다.", 500);
  }
}
export async function DELETE(request) {
  if (!adminAuthorized(request)) return jsonError("관리자 인증이 필요합니다.", 401);
  try {
    const body = await request.json();
    const id = Number(body.id);
    if (!Number.isSafeInteger(id) || id <= 0) return jsonError("올바른 게시글 번호가 아닙니다.");
    await ensureBoardTables();
    const sql = getSql();
    const rows = await sql`DELETE FROM viewer_posts WHERE id = ${id} RETURNING id`;
    if (!rows.length) return jsonError("게시글을 찾을 수 없습니다.", 404);
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Viewer posts DELETE:", error);
    return jsonError("게시글 삭제 중 오류가 발생했습니다.", 500);
  }
}

function validateAttachments(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 10) return null;
  const allowedTypes = new Set([
    "image/jpeg", "image/png", "image/webp", "image/gif",
    "application/pdf", "text/plain", "text/csv",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation"
  ]);
  const result = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || typeof item.url !== "string") return null;
    let url;
    try { url = new URL(item.url); } catch { return null; }
    if (url.protocol !== "https:" || url.username || url.password) return null;
    if (item.type === "link") {
      if (item.url.length > 2048) return null;
      result.push({ type: "link", url: url.toString(), name: String(item.name || url.hostname).slice(0, 150) });
      continue;
    }
    if (!url.hostname.endsWith(".public.blob.vercel-storage.com")) return null;
    if (typeof item.contentType !== "string" || !allowedTypes.has(item.contentType)) return null;
    const size = Number(item.size);
    const image = item.contentType.startsWith("image/");
    if (!Number.isSafeInteger(size) || size <= 0 || size > (image ? 8 : 15) * 1024 * 1024) return null;
    result.push({
      url: url.toString(), contentType: item.contentType, size,
      name: String(item.name || "????").slice(0, 150)
    });
  }
  return result;
}


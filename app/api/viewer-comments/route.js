import { ensureBoardTables, getSql, checkRateLimit, adminAuthorized, validateText, moderationMessage, jsonError } from "../viewer-board/db.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const postId = Number(new URL(request.url).searchParams.get("postId"));
    if (!Number.isSafeInteger(postId) || postId <= 0) return jsonError("게시글 번호가 올바르지 않습니다.");
    await ensureBoardTables();
    const sql = getSql();
    const comments = await sql`
      SELECT id, post_id, nickname, content, created_at
      FROM viewer_comments
      WHERE post_id = ${postId}
      ORDER BY created_at ASC
      LIMIT 300
    `;
    return Response.json({ ok: true, comments });
  } catch (error) {
    console.error("Viewer comments GET:", error);
    return jsonError("댓글을 불러오지 못했습니다.", 500);
  }
}

export async function POST(request) {
  try {
    if (!(await checkRateLimit(request, "comment", 15))) return jsonError("댓글 작성은 10분에 15회까지 가능합니다.", 429);
    const body = await request.json();
    const postId = Number(body.postId);
    const nickname = validateText(body.nickname, 40);
    const content = validateText(body.content, 1000);
    if (!Number.isSafeInteger(postId) || postId <= 0) return jsonError("게시글 번호가 올바르지 않습니다.");
    if (nickname.length < 2) return jsonError("닉네임은 2자 이상 입력해 주세요.");
    if (content.length < 2) return jsonError("댓글을 2자 이상 입력해 주세요.");
    const blocked = moderationMessage(content);
    if (blocked) return jsonError(blocked, 422);
    await ensureBoardTables();
    const sql = getSql();
    const exists = await sql`SELECT id FROM viewer_posts WHERE id = ${postId}`;
    if (!exists.length) return jsonError("게시글을 찾을 수 없습니다.", 404);
    const rows = await sql`
      INSERT INTO viewer_comments (post_id, nickname, content)
      VALUES (${postId}, ${nickname}, ${content})
      RETURNING id, post_id, nickname, content, created_at
    `;
    return Response.json({ ok: true, comment: rows[0] }, { status: 201 });
  } catch (error) {
    console.error("Viewer comments POST:", error);
    return jsonError("댓글 등록 중 오류가 발생했습니다.", 500);
  }
}

export async function DELETE(request) {
  if (!adminAuthorized(request)) return jsonError("관리자 인증이 필요합니다.", 401);
  try {
    const body = await request.json();
    const id = Number(body.id);
    if (!Number.isSafeInteger(id) || id <= 0) return jsonError("올바른 댓글 번호가 아닙니다.");
    await ensureBoardTables();
    const sql = getSql();
    const rows = await sql`DELETE FROM viewer_comments WHERE id = ${id} RETURNING id`;
    if (!rows.length) return jsonError("댓글을 찾을 수 없습니다.", 404);
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Viewer comments DELETE:", error);
    return jsonError("댓글 삭제 중 오류가 발생했습니다.", 500);
  }
}

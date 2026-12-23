import { ensureBoardTables, getSql, checkRateLimit, adminAuthorized, validateText, moderationMessage, jsonError } from "../viewer-board/db.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureBoardTables();
    const sql = getSql();
    const posts = await sql`
      SELECT p.id, p.nickname, p.title, p.content, p.created_at,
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
    if (!(await checkRateLimit(request, "post", 5))) return jsonError("게시글 작성은 10분에 5회까지 가능합니다.", 429);
    const body = await request.json();
    const nickname = validateText(body.nickname, 40);
    const title = validateText(body.title, 100);
    const content = validateText(body.content, 5000);
    if (nickname.length < 2) return jsonError("닉네임은 2자 이상 입력해 주세요.");
    if (title.length < 2) return jsonError("제목은 2자 이상 입력해 주세요.");
    if (content.length < 2) return jsonError("내용을 2자 이상 입력해 주세요.");
    const blocked = moderationMessage(`${title}\n${content}`);
    if (blocked) return jsonError(blocked, 422);
    await ensureBoardTables();
    const sql = getSql();
    const rows = await sql`
      INSERT INTO viewer_posts (nickname, title, content)
      VALUES (${nickname}, ${title}, ${content})
      RETURNING id, nickname, title, content, created_at
    `;
    return Response.json({ ok: true, post: { ...rows[0], comment_count: 0 } }, { status: 201 });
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

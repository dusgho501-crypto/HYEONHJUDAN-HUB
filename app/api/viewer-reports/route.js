import { ensureBoardTables, getSql, checkRateLimit, adminAuthorized, validateText, jsonError } from "../viewer-board/db.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    if (!(await checkRateLimit(request, "report", 8))) return jsonError("신고는 10분에 8회까지 가능합니다.", 429);
    const body = await request.json();
    const targetType = body.targetType === "comment" ? "comment" : "post";
    const targetId = Number(body.targetId);
    const reason = validateText(body.reason, 500);
    if (!Number.isSafeInteger(targetId) || targetId <= 0) return jsonError("신고 대상이 올바르지 않습니다.");
    if (reason.length < 3) return jsonError("신고 사유를 3자 이상 입력해 주세요.");
    await ensureBoardTables();
    const sql = getSql();
    const table = targetType === "post" ? "viewer_posts" : "viewer_comments";
    const rows = targetType === "post"
      ? await sql`SELECT id FROM viewer_posts WHERE id = ${targetId}`
      : await sql`SELECT id FROM viewer_comments WHERE id = ${targetId}`;
    if (!rows.length) return jsonError("신고 대상을 찾을 수 없습니다.", 404);
    await sql`
      INSERT INTO viewer_reports (target_type, target_id, reason)
      VALUES (${targetType}, ${targetId}, ${reason})
    `;
    return Response.json({ ok: true }, { status: 201 });
  } catch (error) {
    console.error("Viewer reports POST:", error);
    return jsonError("신고 접수 중 오류가 발생했습니다.", 500);
  }
}

export async function GET(request) {
  if (!adminAuthorized(request)) return jsonError("관리자 인증이 필요합니다.", 401);
  try {
    await ensureBoardTables();
    const sql = getSql();
    const reports = await sql`
      SELECT id, target_type, target_id, reason, created_at, status
      FROM viewer_reports
      ORDER BY CASE WHEN status = 'open' THEN 0 ELSE 1 END, created_at DESC
      LIMIT 200
    `;
    return Response.json({ ok: true, reports });
  } catch (error) {
    console.error("Viewer reports GET:", error);
    return jsonError("신고 내역을 불러오지 못했습니다.", 500);
  }
}

export async function PATCH(request) {
  if (!adminAuthorized(request)) return jsonError("관리자 인증이 필요합니다.", 401);
  try {
    const body = await request.json();
    const id = Number(body.id);
    const status = body.status === "resolved" ? "resolved" : "open";
    if (!Number.isSafeInteger(id) || id <= 0) return jsonError("신고 번호가 올바르지 않습니다.");
    await ensureBoardTables();
    const sql = getSql();
    const rows = await sql`UPDATE viewer_reports SET status = ${status} WHERE id = ${id} RETURNING id`;
    if (!rows.length) return jsonError("신고 내역을 찾을 수 없습니다.", 404);
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Viewer reports PATCH:", error);
    return jsonError("신고 상태 변경에 실패했습니다.", 500);
  }
}

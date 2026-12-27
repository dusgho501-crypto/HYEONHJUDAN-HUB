import {
  createSession,
  sessionCookie,
  verifyCodeHash,
  verifyPassword,
} from "../auth.js";
import {
  checkRateLimit,
  ensureBoardTables,
  getSql,
  jsonError,
  validateText,
} from "../../viewer-board/db.js";

export async function POST(request) {
  try {
    if (!(await checkRateLimit(request, "member-login", 5))) {
      return jsonError("로그인 시도가 많습니다. 10분 후 다시 시도해 주세요.", 429);
    }

    const body = await request.json();
    const email = validateText(body.email, 254).toLowerCase();
    const password = typeof body.password === "string" ? body.password : "";
    const code = typeof body.verificationCode === "string"
      ? body.verificationCode.trim().toUpperCase()
      : "";

    if (!email || !password || !/^[A-Z]{8}$/.test(code)) {
      return jsonError("이메일, 비밀번호, 8자리 개인 인증 코드를 확인해 주세요.", 400);
    }

    await ensureBoardTables();

    const sql = getSql();
    const rows = await sql`
      SELECT id, email, nickname, password_salt, password_hash,
             verification_code_hash, status
      FROM viewer_members
      WHERE LOWER(email) = ${email}
      LIMIT 1
    `;

    const member = rows[0];

    if (!member || member.status !== "active") {
      return jsonError("로그인 정보가 올바르지 않습니다.", 401);
    }

    const passwordValid = await verifyPassword(
      password,
      member.password_salt,
      member.password_hash
    );

    const codeValid = verifyCodeHash(
      code,
      member.verification_code_hash
    );

    if (!passwordValid || !codeValid) {
      return jsonError("로그인 정보가 올바르지 않습니다.", 401);
    }

    const token = await createSession(member.id);

    return Response.json(
      {
        ok: true,
        member: {
          id: member.id,
          email: member.email,
          nickname: member.nickname,
        },
      },
      {
        status: 200,
        headers: {
          "Set-Cookie": sessionCookie(token),
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    console.error("로그인 처리 오류:", error);
    return jsonError("로그인 중 오류가 발생했습니다.", 500);
  }
}

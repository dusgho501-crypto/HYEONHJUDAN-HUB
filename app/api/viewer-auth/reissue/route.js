import {
  generateVerificationCode,
  hashVerificationCode,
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
    if (!(await checkRateLimit(request, "member-reissue", 5))) {
      return jsonError("요청이 많습니다. 잠시 후 다시 시도해 주세요.", 429);
    }

    const body = await request.json();
    const email = validateText(body.email, 254).toLowerCase();
    const password = typeof body.password === "string" ? body.password : "";

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        password.length < 10 || password.length > 128) {
      return jsonError("이메일 또는 비밀번호를 확인해 주세요.", 400);
    }

    await ensureBoardTables();
    const sql = getSql();

    const members = await sql`
      SELECT id, password_salt, password_hash
      FROM viewer_members
      WHERE LOWER(email) = ${email}
        AND status = 'active'
      LIMIT 1
    `;

    const member = members[0];

    if (!member || !(await verifyPassword(
      password,
      member.password_salt,
      member.password_hash
    ))) {
      return jsonError("이메일 또는 비밀번호를 확인해 주세요.", 401);
    }

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const verificationCode = generateVerificationCode();
      const codeHash = hashVerificationCode(verificationCode);

      try {
        const updated = await sql`
          UPDATE viewer_members
          SET verification_code_hash = ${codeHash}
          WHERE id = ${member.id}
          RETURNING id
        `;

        if (!updated.length) {
          return jsonError("인증 코드 재발급에 실패했습니다.", 500);
        }

        return Response.json(
          {
            ok: true,
            verificationCode,
            message: "새 인증 코드가 발급되었습니다. 안전한 곳에 보관해 주세요.",
          },
          { headers: { "Cache-Control": "no-store" } }
        );
      } catch (error) {
        if (error?.code === "23505") continue;
        throw error;
      }
    }

    return jsonError("인증 코드 발급에 실패했습니다. 다시 시도해 주세요.", 500);
  } catch (error) {
    console.error("인증 코드 재발급 오류:", error);
    return jsonError("인증 코드 재발급 중 오류가 발생했습니다.", 500);
  }
}

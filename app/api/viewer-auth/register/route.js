import {
  createSession,
  generateVerificationCode,
  hashPassword,
  hashVerificationCode,
  sessionCookie,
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
    if (!(await checkRateLimit(request, "member-register", 5))) {
      return jsonError("가입 요청이 많습니다. 잠시 후 다시 시도해 주세요.", 429);
    }

    const body = await request.json();
    const email = validateText(body.email, 254).toLowerCase();
    const nickname = validateText(body.nickname, 40);
    const password = typeof body.password === "string" ? body.password : "";

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonError("올바른 이메일 주소를 입력해 주세요.");
    }

    if (nickname.length < 2) {
      return jsonError("닉네임은 2자 이상 입력해 주세요.");
    }

    if (password.length < 10 || password.length > 128) {
      return jsonError("비밀번호는 10자 이상 128자 이하로 입력해 주세요.");
    }

    await ensureBoardTables();

    const sql = getSql();
    const passwordData = await hashPassword(password);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const verificationCode = generateVerificationCode();
      const codeHash = hashVerificationCode(verificationCode);

      try {
        const rows = await sql`
          INSERT INTO viewer_members (
            email,
            nickname,
            password_salt,
            password_hash,
            verification_code_hash
          )
          VALUES (
            ${email},
            ${nickname},
            ${passwordData.salt},
            ${passwordData.hash},
            ${codeHash}
          )
          RETURNING id, email, nickname
        `;

        const member = rows[0];
        const token = await createSession(member.id);

        return Response.json(
          {
            ok: true,
            member,
            verificationCode,
            message: "회원가입이 완료되었습니다. 개인 인증 코드를 안전한 곳에 보관해 주세요.",
          },
          {
            status: 201,
            headers: {
              "Set-Cookie": sessionCookie(token),
              "Cache-Control": "no-store",
            },
          }
        );
      } catch (error) {
        if (error?.code === "23505") {
          const existing = await sql`
            SELECT
              EXISTS (
                SELECT 1 FROM viewer_members WHERE LOWER(email) = ${email}
              ) AS email_exists,
              EXISTS (
                SELECT 1 FROM viewer_members WHERE LOWER(nickname) = LOWER(${nickname})
              ) AS nickname_exists
          `;

          if (existing[0]?.email_exists) {
            return jsonError("이미 가입된 이메일입니다.", 409);
          }

          if (existing[0]?.nickname_exists) {
            return jsonError("이미 사용 중인 닉네임입니다.", 409);
          }

          continue;
        }

        throw error;
      }
    }

    return jsonError("인증 코드 발급에 실패했습니다. 다시 시도해 주세요.", 500);
  } catch (error) {
    console.error("회원가입 처리 오류:", error);
    return jsonError("회원가입 중 오류가 발생했습니다.", 500);
  }
}

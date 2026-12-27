import { getSessionMember } from "../auth.js";
import { jsonError } from "../../viewer-board/db.js";

export async function GET(request) {
  try {
    const member = await getSessionMember(request);

    if (!member) {
      return Response.json(
        { ok: true, member: null },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    return Response.json(
      {
        ok: true,
        member: {
          id: member.id,
          email: member.email,
          nickname: member.nickname,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("회원 정보 확인 오류:", error);
    return jsonError("회원 정보를 확인하지 못했습니다.", 500);
  }
}

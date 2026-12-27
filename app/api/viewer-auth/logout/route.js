import {
  clearSessionCookie,
  deleteSession,
} from "../auth.js";
import { jsonError } from "../../viewer-board/db.js";

export async function POST(request) {
  try {
    await deleteSession(request);

    return Response.json(
      { ok: true, message: "로그아웃되었습니다." },
      {
        headers: {
          "Set-Cookie": clearSessionCookie(),
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    console.error("로그아웃 처리 오류:", error);
    return jsonError("로그아웃 중 오류가 발생했습니다.", 500);
  }
}

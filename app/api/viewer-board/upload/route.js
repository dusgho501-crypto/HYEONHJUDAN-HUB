import { put } from "@vercel/blob";
import { randomUUID } from "node:crypto";
import { checkRateLimit, jsonError } from "../db.js";
import { getSessionMember } from "../../viewer-auth/auth.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_TYPES = {
  "image/jpeg": { ext: "jpg", max: 8 * 1024 * 1024 },
  "image/png": { ext: "png", max: 8 * 1024 * 1024 },
  "image/webp": { ext: "webp", max: 8 * 1024 * 1024 },
  "image/gif": { ext: "gif", max: 8 * 1024 * 1024 },
  "application/pdf": { ext: "pdf", max: 15 * 1024 * 1024 },
  "text/plain": { ext: "txt", max: 15 * 1024 * 1024 },
  "text/csv": { ext: "csv", max: 15 * 1024 * 1024 },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { ext: "docx", max: 15 * 1024 * 1024 },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": { ext: "xlsx", max: 15 * 1024 * 1024 },
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": { ext: "pptx", max: 15 * 1024 * 1024 }
};

export async function POST(request) {
  try {
    const member = await getSessionMember(request);
    if (!member) return jsonError("파일 업로드는 로그인한 회원만 가능합니다.", 401);

    if (!(await checkRateLimit(request, "upload", 10))) {
      return jsonError("파일 업로드는 10분에 10회까지 가능합니다.", 429);
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!file || typeof file.arrayBuffer !== "function") {
      return jsonError("업로드할 파일을 선택해 주세요.");
    }

    const typeInfo = ALLOWED_TYPES[file.type];
    if (!typeInfo) return jsonError("지원하지 않는 파일 형식입니다.");

    if (file.size <= 0 || file.size > typeInfo.max) {
      return jsonError(typeInfo.max < 10 * 1024 * 1024
        ? "이미지는 8MB 이하만 업로드할 수 있습니다."
        : "문서 파일은 15MB 이하만 업로드할 수 있습니다.");
    }

    const pathname = `viewer-board/${Date.now()}-${randomUUID()}.${typeInfo.ext}`;

    const blob = await put(pathname, file, {
      access: "public",
      addRandomSuffix: true,
      contentType: file.type,
    });

    return Response.json({
      ok: true,
      file: {
        url: blob.url,
        pathname: blob.pathname,
        contentType: file.type,
        size: file.size,
        name: String(file.name || "첨부파일").slice(0, 150),
      }
    }, { status: 201 });
  } catch (error) {
    console.error("Viewer board upload:", error);
    return jsonError("파일 업로드 중 오류가 발생했습니다. 저장소 설정을 확인해 주세요.", 500);
  }
}


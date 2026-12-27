import { saveBoardSubscription, removeBoardSubscription } from "../push-service.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const body = await request.json();
    await saveBoardSubscription(body);
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Board push subscribe:", error);
    return Response.json(
      { ok: false, error: error.message || "알림 신청에 실패했습니다." },
      { status: 400 }
    );
  }
}

export async function DELETE(request) {
  try {
    const body = await request.json();
    await removeBoardSubscription(body.endpoint);
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Board push unsubscribe:", error);
    return Response.json(
      { ok: false, error: error.message || "알림 해제에 실패했습니다." },
      { status: 400 }
    );
  }
}

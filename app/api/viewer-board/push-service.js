import { neon } from "@neondatabase/serverless";
import webpush from "web-push";

const databaseUrl = process.env.DATABASE_URL;
const sql = databaseUrl ? neon(databaseUrl) : null;

let tablePromise;

function getSql() {
  if (!sql) throw new Error("DATABASE_URL이 설정되지 않았습니다.");
  return sql;
}

async function ensureTable() {
  if (!tablePromise) {
    tablePromise = getSql()`
      CREATE TABLE IF NOT EXISTS viewer_board_push_subscriptions (
        id BIGSERIAL PRIMARY KEY,
        endpoint TEXT UNIQUE NOT NULL,
        subscription JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `.catch((error) => {
      tablePromise = null;
      throw error;
    });
  }
  await tablePromise;
}

function configurePush() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) {
    throw new Error("VAPID 키가 설정되지 않았습니다.");
  }
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:admin@example.com",
    publicKey,
    privateKey
  );
}

export async function saveBoardSubscription(subscription) {
  if (!subscription || typeof subscription.endpoint !== "string" ||
      !subscription.endpoint.startsWith("https://") ||
      !subscription.keys?.p256dh || !subscription.keys?.auth) {
    throw new Error("푸시 구독 정보가 올바르지 않습니다.");
  }

  await ensureTable();
  await getSql()`
    INSERT INTO viewer_board_push_subscriptions (endpoint, subscription)
    VALUES (${subscription.endpoint}, ${JSON.stringify(subscription)}::jsonb)
    ON CONFLICT (endpoint) DO UPDATE
    SET subscription = EXCLUDED.subscription
  `;
}

export async function removeBoardSubscription(endpoint) {
  if (typeof endpoint !== "string" || !endpoint.startsWith("https://")) {
    throw new Error("구독 주소가 올바르지 않습니다.");
  }

  await ensureTable();
  await getSql()`
    DELETE FROM viewer_board_push_subscriptions
    WHERE endpoint = ${endpoint}
  `;
}

export async function sendBoardPostNotification(post) {
  await ensureTable();
  configurePush();

  const subscriptions = await getSql()`
    SELECT endpoint, subscription
    FROM viewer_board_push_subscriptions
  `;

  const payload = JSON.stringify({
    title: "💜 현주님의 시청자 이야기방",
    body: `${String(post.nickname || "시청자").slice(0, 30)}님이 새 글을 남겼어요: ${String(post.title || "").slice(0, 70)}`,
    url: "/viewer-board"
  });

  await Promise.allSettled(subscriptions.map(async (item) => {
    try {
      await webpush.sendNotification(item.subscription, payload);
    } catch (error) {
      if (error.statusCode === 404 || error.statusCode === 410) {
        await getSql()`
          DELETE FROM viewer_board_push_subscriptions
          WHERE endpoint = ${item.endpoint}
        `;
      } else {
        console.error("Viewer board push failed:", error.statusCode || error.message);
      }
    }
  }));
}

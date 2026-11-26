import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings } from "@/db/schema";

export type CronStatus = { lastAt: Date | null; lastResult: string | null; rejectedAt: Date | null };

/**
 * Ghi lại 1 lần cron gọi route kiểm tra giá, để trang Cài đặt cho biết cron-job.org có đang chạy không.
 * Lỗi khi ghi (VD database chưa chạy migration) không được làm hỏng lần kiểm tra giá.
 */
export async function recordCronRun(result: string | null, rejected = false): Promise<void> {
  try {
    const db = await getDb();
    const now = new Date();
    const set = rejected ? { cronRejectedAt: now } : { cronLastAt: now, cronLastResult: result };
    await db
      .insert(appSettings)
      .values({ id: 1, ...set })
      .onConflictDoUpdate({ target: appSettings.id, set });
  } catch (err) {
    console.error("[cron] không ghi được lịch sử chạy:", err);
  }
}

export async function getCronStatus(): Promise<CronStatus> {
  try {
    const db = await getDb();
    const [row] = await db
      .select({ lastAt: appSettings.cronLastAt, lastResult: appSettings.cronLastResult, rejectedAt: appSettings.cronRejectedAt })
      .from(appSettings)
      .where(eq(appSettings.id, 1));
    return row ?? { lastAt: null, lastResult: null, rejectedAt: null };
  } catch {
    return { lastAt: null, lastResult: null, rejectedAt: null };
  }
}

/** Tóm tắt kết quả 1 lần chạy để hiện trong Cài đặt */
export function describeRun(s: { checked: number; updated: string[]; missing: string[]; alerts: string[]; telegram: string }): string {
  if (s.checked === 0) return "Chưa có mã nào đang nắm giữ";
  const parts = [`Cập nhật ${s.updated.length}/${s.checked} mã`];
  if (s.missing.length) parts.push(`thiếu giá ${s.missing.join(", ")}`);
  const tele: Record<string, string> = { sent: "đã gửi", failed: "gửi lỗi", skipped: "chưa cấu hình", none: "không gửi" };
  if (s.alerts.length) parts.push(`${s.alerts.length} cảnh báo, Telegram ${tele[s.telegram] ?? s.telegram}`);
  return parts.join(" · ");
}

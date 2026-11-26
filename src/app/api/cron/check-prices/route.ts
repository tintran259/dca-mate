import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/lib/auth";
import { runPriceCheck } from "@/lib/check";
import { describeRun, recordCronRun } from "@/lib/cron-log";
import { isTradingHours } from "@/lib/market";

// Lấy giá nhiều nguồn + gửi Telegram có thể lâu hơn mặc định
export const maxDuration = 60;

// cron-job.org gọi vào đây mỗi 5 phút:
//   GET /api/cron/check-prices   với header  Authorization: Bearer <CRON_SECRET>
//   (hoặc ?secret=<CRON_SECRET> nếu dịch vụ cron không cho đặt header)
// Thêm ?force=1 để chạy cả ngoài giờ giao dịch.
// Mỗi lần gọi được ghi lại (lần cuối, kết quả) để trang Cài đặt cho biết cron có đang chạy không.
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  const provided = auth?.replace(/^Bearer\s+/i, "") ?? request.nextUrl.searchParams.get("secret");
  if (!secret || !provided || !safeEqual(provided, secret)) {
    await recordCronRun(null, true);
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const vnTime = now.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
  if (!isTradingHours(now) && request.nextUrl.searchParams.get("force") !== "1") {
    await recordCronRun("Ngoài giờ giao dịch, bỏ qua");
    return NextResponse.json({ skipped: "Ngoài giờ giao dịch", vnTime });
  }

  try {
    const summary = await runPriceCheck();
    await recordCronRun(describeRun(summary));
    return NextResponse.json({ ...summary, vnTime });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await recordCronRun(`Lỗi: ${message}`);
    return NextResponse.json({ error: message, vnTime }, { status: 500 });
  }
}

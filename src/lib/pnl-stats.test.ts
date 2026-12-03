import { describe, expect, it } from "vitest";
import type { TxInput } from "./calc";
import { buildSymbolDays, dayStats, periodStats, summarize, type Ohlc } from "./pnl-stats";

let id = 0;
const buy = (tradeDate: string, price: number, quantity: number): TxInput => ({
  id: ++id,
  side: "buy",
  tradeDate,
  price,
  quantity,
  fee: 0,
  tax: 0,
});
const sell = (tradeDate: string, price: number, quantity: number): TxInput => ({ ...buy(tradeDate, price, quantity), side: "sell" });
const candle = (date: string, low: number, high: number, close: number): Ohlc => ({ date, high, low, close });

describe("lãi/lỗ cao nhất, thấp nhất trong phiên", () => {
  it("tính theo giá cao/thấp/đóng cửa so với giá vốn, bỏ ngày trước khi mua", () => {
    const rows = buildSymbolDays(
      [{ symbol: "HPG", lastPrice: null, txs: [buy("2026-01-05", 20_000, 1000)] }],
      new Map([["HPG", [candle("2026-01-02", 19_000, 21_000, 20_000), candle("2026-01-05", 19_500, 21_000, 20_500)]]]),
      "2026-01-06",
    );
    expect(rows).toEqual([
      { date: "2026-01-05", symbol: "HPG", quantity: 1000, cost: 20_000_000, best: 1_000_000, worst: -500_000, end: 500_000 },
    ]);
  });

  it("giá vốn và số cổ theo cuối từng ngày (mua thêm làm giảm giá vốn), bán hết thì không tính", () => {
    const rows = buildSymbolDays(
      [{ symbol: "HPG", lastPrice: null, txs: [buy("2026-01-05", 20_000, 1000), buy("2026-01-06", 18_000, 1000), sell("2026-01-08", 19_000, 2000)] }],
      new Map([
        ["HPG", [candle("2026-01-05", 20_000, 20_000, 20_000), candle("2026-01-06", 18_000, 20_000, 19_000), candle("2026-01-08", 19_000, 19_000, 19_000)]],
      ]),
      "2026-01-09",
    );
    expect(rows.map((r) => r.date)).toEqual(["2026-01-05", "2026-01-06"]);
    // Ngày 6: 2000 cổ, giá vốn 19.000
    expect(rows[1]).toMatchObject({ quantity: 2000, best: 2_000_000, worst: -2_000_000, end: 0 });
  });

  it("phiên hôm nay chưa có nến ngày thì dùng giá hiện tại", () => {
    const rows = buildSymbolDays([{ symbol: "CTG", lastPrice: 33_000, txs: [buy("2026-03-02", 30_000, 100)] }], new Map(), "2026-03-02");
    expect(rows).toEqual([{ date: "2026-03-02", symbol: "CTG", quantity: 100, cost: 3_000_000, best: 300_000, worst: 300_000, end: 300_000 }]);
  });

  it("cả danh mục cộng từng mã theo ngày; lọc 1 mã thì chỉ lấy mã đó", () => {
    const rows = buildSymbolDays(
      [
        { symbol: "HPG", lastPrice: null, txs: [buy("2026-01-05", 20_000, 1000)] },
        { symbol: "CTG", lastPrice: null, txs: [buy("2026-01-05", 30_000, 100)] },
      ],
      new Map([
        ["HPG", [candle("2026-01-05", 19_000, 21_000, 20_000)]],
        ["CTG", [candle("2026-01-05", 29_000, 32_000, 31_000)]],
      ]),
      "2026-01-06",
    );
    expect(dayStats(rows, null)).toEqual([{ date: "2026-01-05", cost: 23_000_000, best: 1_200_000, worst: -1_100_000, end: 100_000 }]);
    expect(dayStats(rows, "CTG")[0]).toMatchObject({ best: 200_000, worst: -100_000 });
  });
});

describe("thống kê theo tháng, năm", () => {
  const days = [
    { date: "2025-12-30", cost: 10_000_000, best: 500_000, worst: -200_000, end: 100_000 },
    { date: "2026-01-05", cost: 10_000_000, best: 300_000, worst: -900_000, end: -400_000 },
    { date: "2026-01-06", cost: 20_000_000, best: 1_000_000, worst: -100_000, end: 600_000 },
    { date: "2026-02-02", cost: 20_000_000, best: 200_000, worst: -300_000, end: -100_000 },
  ];

  it("mỗi tháng: ngày lời cao nhất, ngày lỗ sâu nhất, cuối tháng, số phiên lời/lỗ", () => {
    const months = periodStats(days, "month");
    expect(months.map((m) => m.key)).toEqual(["2025-12", "2026-01", "2026-02"]);
    expect(months[1]).toEqual({
      key: "2026-01",
      days: 2,
      best: { value: 1_000_000, pct: 5, date: "2026-01-06" },
      worst: { value: -900_000, pct: -9, date: "2026-01-05" },
      end: { value: 600_000, pct: 3, date: "2026-01-06" },
      upDays: 1,
      downDays: 1,
    });
  });

  it("theo năm và tóm tắt toàn bộ", () => {
    expect(periodStats(days, "year").map((y) => [y.key, y.days])).toEqual([
      ["2025", 1],
      ["2026", 3],
    ]);
    const all = summarize(days)!;
    expect(all.best.date).toBe("2026-01-06");
    expect(all.worst.date).toBe("2026-01-05");
    expect(all.end.date).toBe("2026-02-02");
    expect([all.days, all.upDays, all.downDays]).toEqual([4, 2, 2]);
    expect(summarize([])).toBeNull();
  });
});

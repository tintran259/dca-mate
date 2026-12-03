import { computeHolding, type TxInput } from "./calc";

/** Nến ngày: giá cao nhất, thấp nhất, đóng cửa (đồng) */
export type Ohlc = { date: string; high: number; low: number; close: number };

/**
 * Lãi/lỗ tạm tính (chưa bán) của 1 mã trong 1 phiên, so với giá vốn TB cuối ngày đó:
 * best = lúc giá lên cao nhất, worst = lúc giá xuống thấp nhất, end = lúc đóng cửa.
 */
export type SymbolDay = {
  date: string;
  symbol: string;
  quantity: number;
  /** Tổng vốn đang rót vào mã (giá vốn × số cổ) */
  cost: number;
  best: number;
  worst: number;
  end: number;
};

/** Gộp nhiều mã (hoặc 1 mã) trong 1 phiên */
export type DayStat = { date: string; cost: number; best: number; worst: number; end: number };

/** Một kỳ (tháng hoặc năm): ngày lời cao nhất, ngày lỗ sâu nhất, lãi/lỗ cuối kỳ */
export type PeriodStat = {
  key: string;
  days: number;
  best: { value: number; pct: number; date: string };
  worst: { value: number; pct: number; date: string };
  end: { value: number; pct: number; date: string };
  /** Số phiên đóng cửa đang lời / đang lỗ */
  upDays: number;
  downDays: number;
};

export type StatsInput = { symbol: string; lastPrice: number | null; txs: TxInput[] };

/**
 * Lãi/lỗ cao nhất, thấp nhất trong từng phiên của từng mã, từ ngày mua đầu tiên tới hôm nay.
 * Số cổ và giá vốn lấy theo cuối ngày (đã tính lệnh trong ngày). Phiên hôm nay chưa có nến ngày
 * thì dùng giá hiện tại cho cả cao, thấp và đóng cửa.
 */
export function buildSymbolDays(positions: StatsInput[], ohlc: Map<string, Ohlc[]>, today: string): SymbolDay[] {
  const out: SymbolDay[] = [];
  for (const p of positions) {
    if (p.txs.length === 0) continue;
    const start = p.txs.map((t) => t.tradeDate).sort()[0];
    const candles = (ohlc.get(p.symbol) ?? []).filter((c) => c.date >= start && c.date <= today);
    if (p.lastPrice && !candles.some((c) => c.date === today)) {
      candles.push({ date: today, high: p.lastPrice, low: p.lastPrice, close: p.lastPrice });
    }
    for (const c of candles) {
      const holding = computeHolding(p.txs.filter((t) => t.tradeDate <= c.date));
      if (holding.quantity === 0) continue;
      const pnl = (price: number) => (price - holding.avgCost) * holding.quantity;
      out.push({
        date: c.date,
        symbol: p.symbol,
        quantity: holding.quantity,
        cost: holding.totalCost,
        best: pnl(c.high),
        worst: pnl(c.low),
        end: pnl(c.close),
      });
    }
  }
  return out.sort((a, b) => (a.date === b.date ? a.symbol.localeCompare(b.symbol) : a.date < b.date ? -1 : 1));
}

/**
 * Gộp theo ngày cho 1 mã (symbol) hoặc cả danh mục (null).
 * Cả danh mục: cộng đỉnh/đáy của từng mã, nên là mức tối đa có thể (các mã không nhất thiết đạt đỉnh cùng lúc).
 */
export function dayStats(rows: SymbolDay[], symbol: string | null): DayStat[] {
  const byDate = new Map<string, DayStat>();
  for (const r of rows) {
    if (symbol && r.symbol !== symbol) continue;
    const d = byDate.get(r.date) ?? { date: r.date, cost: 0, best: 0, worst: 0, end: 0 };
    d.cost += r.cost;
    d.best += r.best;
    d.worst += r.worst;
    d.end += r.end;
    byDate.set(r.date, d);
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

const pct = (value: number, cost: number) => (cost > 0 ? (value / cost) * 100 : 0);

/** Gộp các phiên theo tháng (YYYY-MM), năm (YYYY) hoặc tất cả ("all"), sắp theo thời gian */
export function periodStats(days: DayStat[], by: "month" | "year" | "all"): PeriodStat[] {
  const groups = new Map<string, DayStat[]>();
  for (const d of days) {
    const key = by === "month" ? d.date.slice(0, 7) : by === "year" ? d.date.slice(0, 4) : "all";
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  return [...groups].map(([key, list]) => {
    const best = list.reduce((a, b) => (b.best > a.best ? b : a));
    const worst = list.reduce((a, b) => (b.worst < a.worst ? b : a));
    const last = list.at(-1)!;
    return {
      key,
      days: list.length,
      best: { value: best.best, pct: pct(best.best, best.cost), date: best.date },
      worst: { value: worst.worst, pct: pct(worst.worst, worst.cost), date: worst.date },
      end: { value: last.end, pct: pct(last.end, last.cost), date: last.date },
      upDays: list.filter((d) => d.end > 0).length,
      downDays: list.filter((d) => d.end < 0).length,
    };
  });
}

/** Tóm tắt cả 1 danh sách phiên (dùng cho các ô số ở đầu trang) */
export function summarize(days: DayStat[]): PeriodStat | null {
  return periodStats(days, "all")[0] ?? null;
}

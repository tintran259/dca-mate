"use client";

import { useMemo, useState } from "react";
import { Bar, CartesianGrid, ComposedChart, ReferenceLine, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import { ChartContainer } from "@/components/ui/chart";
import type { PnlStatsData } from "@/lib/data";
import { formatMoney, formatPct, trendClass } from "@/lib/format";
import { dayStats, periodStats, summarize, type DayStat, type PeriodStat } from "@/lib/pnl-stats";
import { Segmented } from "./form-controls";
import { Section, WarnText, cn } from "./ui";

type View = "day" | "month" | "year";

/** Một hàng trên biểu đồ và trong bảng: 1 phiên (xem theo ngày) hoặc 1 kỳ (tháng, năm) */
type Row = {
  key: string;
  best: number;
  bestPct: number;
  bestDate: string;
  worst: number;
  worstPct: number;
  worstDate: string;
  end: number;
  endPct: number;
  /** [thấp nhất, cao nhất] cho cột biên độ */
  range: [number, number];
};

const fromDay = (d: DayStat): Row => {
  const pct = (v: number) => (d.cost > 0 ? (v / d.cost) * 100 : 0);
  return {
    key: d.date,
    best: d.best,
    bestPct: pct(d.best),
    bestDate: d.date,
    worst: d.worst,
    worstPct: pct(d.worst),
    worstDate: d.date,
    end: d.end,
    endPct: pct(d.end),
    range: [d.worst, d.best],
  };
};

const fromPeriod = (p: PeriodStat): Row => ({
  key: p.key,
  best: p.best.value,
  bestPct: p.best.pct,
  bestDate: p.best.date,
  worst: p.worst.value,
  worstPct: p.worst.pct,
  worstDate: p.worst.date,
  end: p.end.value,
  endPct: p.end.pct,
  range: [p.worst.value, p.best.value],
});

const MONTH_NAMES = (key: string) => `Tháng ${Number(key.slice(5, 7))}/${key.slice(0, 4)}`;
const shortDate = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const fullDate = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const compact = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });

/** Nhãn trục Y gọn: 850k / 12tr / 1,2 tỷ */
function tickMoney(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 1e9) return `${compact.format(v / 1e9)} tỷ`;
  if (abs >= 1e6) return `${compact.format(v / 1e6)}tr`;
  if (abs >= 1e3) return `${compact.format(v / 1e3)}k`;
  return String(v);
}

const signedMoney = (v: number) => (v > 0 ? `+${formatMoney(v)}` : formatMoney(v));

export function PnlStatsView({ rows, symbols, missing }: PnlStatsData) {
  const [symbol, setSymbol] = useState("");
  // Mặc định xem từng tháng trong năm nay: đầu tháng chỉ có vài phiên nên xem theo ngày hơi trống
  const [view, setView] = useState<View>("month");
  const days = useMemo(() => dayStats(rows, symbol || null), [rows, symbol]);
  const months = useMemo(() => [...new Set(days.map((d) => d.date.slice(0, 7)))], [days]);
  const years = useMemo(() => [...new Set(days.map((d) => d.date.slice(0, 4)))], [days]);
  const [month, setMonth] = useState<string | null>(null);
  const [year, setYear] = useState<string | null>(null);
  // Kỳ đang chọn không còn dữ liệu (đổi mã) thì về kỳ gần nhất
  const activeMonth = month && months.includes(month) ? month : (months.at(-1) ?? "");
  const activeYear = year && years.includes(year) ? year : (years.at(-1) ?? "");

  const scope = useMemo(
    () =>
      view === "day"
        ? days.filter((d) => d.date.startsWith(activeMonth))
        : view === "month"
          ? days.filter((d) => d.date.startsWith(activeYear))
          : days,
    [days, view, activeMonth, activeYear],
  );
  const table: Row[] = useMemo(
    () => (view === "day" ? scope.map(fromDay) : periodStats(scope, view).map(fromPeriod)),
    [scope, view],
  );
  const total = summarize(scope);
  const scopeLabel = view === "day" ? MONTH_NAMES(activeMonth) : view === "month" ? `Năm ${activeYear}` : "Toàn bộ thời gian";
  const subject = symbol || "cả danh mục";

  if (rows.length === 0) {
    return (
      <div className="card p-6 text-center text-sm text-muted">
        Chưa có dữ liệu. Thống kê tính từ ngày mua đầu tiên của mỗi mã, theo giá cao nhất, thấp nhất trong từng phiên.
      </div>
    );
  }

  const openMonth = (key: string) => {
    setMonth(key);
    setView("day");
  };
  const openYear = (key: string) => {
    setYear(key);
    setView("month");
  };

  return (
    <div className="space-y-4">
      {/* Bộ lọc: 1 hàng trên cùng */}
      <div className="card flex flex-col gap-3 p-3 md:flex-row md:items-center">
        {/* Nhiều mã thì cuộn ngang, mỗi nút giữ đủ chữ. `relative` để ô radio ẩn (absolute) nằm trong khung cuộn, không kéo rộng trang */}
        <div className="relative -mx-1 min-w-0 flex-1 overflow-x-auto px-1">
          <div className="w-max min-w-full">
            <Segmented
              name="stats-symbol"
              value={symbol}
              onChange={setSymbol}
              options={[{ value: "", label: "Cả danh mục" }, ...symbols.map((s) => ({ value: s, label: s }))]}
            />
          </div>
        </div>
        <div className="flex gap-2">
          <div className="w-44 shrink-0 sm:w-56">
            <Segmented
              name="stats-view"
              value={view}
              onChange={setView}
              options={[
                { value: "day", label: "Ngày" },
                { value: "month", label: "Tháng" },
                { value: "year", label: "Năm" },
              ]}
            />
          </div>
          {view !== "year" && (
            <select
              aria-label={view === "day" ? "Chọn tháng" : "Chọn năm"}
              className="field min-w-0 flex-1 md:w-36 md:flex-none"
              value={view === "day" ? activeMonth : activeYear}
              onChange={(e) => (view === "day" ? setMonth : setYear)(e.target.value)}
            >
              {(view === "day" ? months : years)
                .slice()
                .reverse()
                .map((k) => (
                  <option key={k} value={k}>
                    {view === "day" ? `${k.slice(5, 7)}/${k.slice(0, 4)}` : k}
                  </option>
                ))}
            </select>
          )}
        </div>
      </div>

      {missing.length > 0 && (
        <WarnText>
          Không lấy được giá cao/thấp theo ngày của {missing.join(", ")}: tạm chỉ tính phiên hôm nay theo giá hiện tại.
        </WarnText>
      )}

      {total && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="stats-summary">
          <SummaryTile label="Lời cao nhất" value={total.best.value} pct={total.best.pct} date={total.best.date} kind="best" />
          <SummaryTile label="Lỗ sâu nhất" value={total.worst.value} pct={total.worst.pct} date={total.worst.date} kind="worst" />
          <SummaryTile label="Lãi/lỗ cuối kỳ" value={total.end.value} pct={total.end.pct} date={total.end.date} kind="end" />
          <div className="card p-4">
            <div className="text-xs text-muted">Phiên đóng cửa lời / lỗ</div>
            <div className="num mt-0.5 text-lg font-semibold">
              <span className="text-up">{total.upDays}</span>
              <span className="text-muted"> / </span>
              <span className="text-down">{total.downDays}</span>
            </div>
            <div className="num text-xs text-muted">trên {total.days} phiên</div>
          </div>
        </div>
      )}

      <Section
        title={`${view === "day" ? "Từng phiên" : view === "month" ? "Từng tháng" : "Từng năm"} · ${scopeLabel}`}
        description={`Biên độ lãi/lỗ tạm tính của ${subject}: cột kéo từ lúc giá thấp nhất tới lúc cao nhất${view === "day" ? " trong phiên" : " trong kỳ"}, so với giá vốn.`}
      >
        <RangeChart rows={table} view={view} />
        <StatsTable rows={table} view={view} onOpen={view === "month" ? openMonth : view === "year" ? openYear : undefined} />
        <p className="hint mt-3">
          Lãi/lỗ tạm tính = (giá − giá vốn TB) × số cổ đang giữ cuối ngày, chưa trừ phí và thuế bán.
          {!symbol && symbols.length > 1 && " Cả danh mục cộng đỉnh, đáy của từng mã nên là mức cao nhất có thể: các mã không nhất thiết lên đỉnh cùng lúc."}
        </p>
      </Section>
    </div>
  );
}

function SummaryTile({
  label,
  value,
  pct,
  date,
  kind,
}: {
  label: string;
  value: number;
  pct: number;
  date: string;
  kind: "best" | "worst" | "end";
}) {
  // Cả kỳ chưa lúc nào lời / lỗ thì nói rõ thay vì hiện số ngược dấu
  const none = (kind === "best" && value <= 0) || (kind === "worst" && value >= 0);
  return (
    <div className="card p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className={cn("num mt-0.5 truncate text-lg font-semibold", none ? "text-muted" : trendClass(value))}>
        {none ? (kind === "best" ? "Chưa lời" : "Không lỗ") : signedMoney(value)}
      </div>
      <div className="num text-xs text-muted">
        {none ? `Thấp nhất ${signedMoney(value)}` : formatPct(pct)} · {kind === "end" ? "phiên " : "ngày "}
        {fullDate(date)}
      </div>
    </div>
  );
}

/** Cột biên độ: phần trên 0 màu lời, phần dưới 0 màu lỗ, vạch ngang là lúc đóng cửa */
function RangeShape(props: { x?: number; y?: number; width?: number; height?: number; payload?: Row }) {
  const { x = 0, y = 0, width = 0, height = 0, payload } = props;
  if (!payload) return null;
  const [low, high] = payload.range;
  const span = high - low;
  // Toạ độ pixel của 1 giá trị, nội suy trong cột (y = đỉnh = high, y + height = đáy = low)
  const at = (v: number) => (span === 0 ? y : y + ((high - v) / span) * height);
  const zero = Math.min(Math.max(at(0), y), y + height);
  const w = Math.max(2, Math.min(width, 24));
  const cx = x + (width - w) / 2;
  const minH = 2;
  return (
    <g>
      {high > 0 && <rect x={cx} y={y} width={w} height={Math.max(minH, zero - y)} rx={2} fill="var(--up)" />}
      {low < 0 && <rect x={cx} y={zero} width={w} height={Math.max(minH, y + height - zero)} rx={2} fill="var(--down)" />}
      <line x1={cx - 3} x2={cx + w + 3} y1={at(payload.end)} y2={at(payload.end)} stroke="var(--text)" strokeWidth={2} strokeLinecap="round" />
    </g>
  );
}

function RangeChart({ rows, view }: { rows: Row[]; view: View }) {
  const label = (k: string) => (view === "day" ? shortDate(k) : view === "month" ? `T${Number(k.slice(5, 7))}` : k);
  return (
    <div role="img" aria-label="Biểu đồ biên độ lãi lỗ, số liệu chi tiết trong bảng bên dưới">
      <ChartContainer config={{}} className="aspect-auto h-60 w-full md:h-72">
        <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="key" tickLine={false} axisLine={false} minTickGap={16} tickMargin={8} tickFormatter={label} />
          <YAxis width={60} tickLine={false} axisLine={false} tickMargin={4} tickCount={5} tickFormatter={tickMoney} />
          <ReferenceLine y={0} stroke="var(--muted)" strokeOpacity={0.6} />
          <Tooltip cursor={{ fill: "var(--surface-2)" }} content={(p) => <RangeTooltip {...p} view={view} />} />
          <Bar dataKey="range" shape={RangeShape} isAnimationActive={false} />
        </ComposedChart>
      </ChartContainer>
    </div>
  );
}

function RangeTooltip({ active, payload, view }: TooltipContentProps & { view: View }) {
  if (!active || !payload?.length) return null;
  const r = payload[0].payload as Row;
  const title = view === "day" ? fullDate(r.key) : view === "month" ? MONTH_NAMES(r.key) : `Năm ${r.key}`;
  const when = (d: string) => (view === "day" ? "" : ` · ${shortDate(d)}`);
  const line = (name: string, v: number, pct: number, extra = "") => (
    <div className="flex justify-between gap-4">
      <span className="text-muted">{name}</span>
      <span className="num font-medium">
        {signedMoney(v)} ({formatPct(pct)}){extra}
      </span>
    </div>
  );
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-md">
      <div className="mb-1 font-semibold">{title}</div>
      {line("Cao nhất", r.best, r.bestPct, when(r.bestDate))}
      {line("Thấp nhất", r.worst, r.worstPct, when(r.worstDate))}
      {line(view === "day" ? "Đóng cửa" : "Cuối kỳ", r.end, r.endPct)}
    </div>
  );
}

function StatsTable({ rows, view, onOpen }: { rows: Row[]; view: View; onOpen?: (key: string) => void }) {
  const head = view === "day" ? "Phiên" : view === "month" ? "Tháng" : "Năm";
  const cell = (v: number, pct: number, date?: string) => (
    <>
      <div className={cn("font-medium whitespace-nowrap", trendClass(v))}>{signedMoney(v)}</div>
      <div className="text-xs whitespace-nowrap text-muted">{formatPct(pct)}</div>
      {date && <div className="text-xs whitespace-nowrap text-muted">{shortDate(date)}</div>}
    </>
  );
  const rowLabel = (k: string) => (view === "month" ? `${k.slice(5, 7)}/${k.slice(0, 4)}` : view === "year" ? k : fullDate(k));
  return (
    <div className="mt-4 max-h-96 overflow-auto">
      <table className="num w-full text-sm" data-testid="stats-table">
        <thead className="sticky top-0 bg-surface">
          <tr className="border-b border-line text-left text-xs text-muted">
            <th className="py-2 pr-2 sm:pr-3 font-medium">{head}</th>
            <th className="py-2 pr-2 sm:pr-3 text-right font-medium">Cao nhất</th>
            <th className="py-2 pr-2 sm:pr-3 text-right font-medium">Thấp nhất</th>
            <th className="py-2 text-right font-medium">{view === "day" ? "Đóng cửa" : "Cuối kỳ"}</th>
          </tr>
        </thead>
        <tbody>
          {[...rows].reverse().map((r) => (
            <tr key={r.key} className="border-b border-line last:border-0">
              <td className="py-2 pr-2 align-top sm:pr-3">
                {onOpen ? (
                  <button
                    type="button"
                    className="font-medium whitespace-nowrap text-primary hover:underline"
                    aria-label={view === "month" ? MONTH_NAMES(r.key) : `Năm ${r.key}`}
                    onClick={() => onOpen(r.key)}
                  >
                    {rowLabel(r.key)}
                  </button>
                ) : (
                  <span className="whitespace-nowrap">{rowLabel(r.key)}</span>
                )}
              </td>
              <td className="py-2 pr-2 align-top sm:pr-3 text-right">{cell(r.best, r.bestPct, view === "day" ? undefined : r.bestDate)}</td>
              <td className="py-2 pr-2 align-top sm:pr-3 text-right">{cell(r.worst, r.worstPct, view === "day" ? undefined : r.worstDate)}</td>
              <td className="py-2 align-top text-right">{cell(r.end, r.endPct)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

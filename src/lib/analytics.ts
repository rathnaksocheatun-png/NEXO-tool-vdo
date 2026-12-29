export type PageInsightValue = {
  name?: string;
  values?: Array<{ value?: unknown; end_time?: string }>;
};

export type DailyPageMetrics = {
  date: string;
  views: number;
  reach: number;
  reactions: number;
};

function sumMetricValue(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return Math.max(0, value);
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) {
    return Math.max(0, Number(value));
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return Object.values(value as Record<string, unknown>).reduce<number>(
      (sum, item) => sum + sumMetricValue(item),
      0,
    );
  }
  return 0;
}

/** Convert Meta's Page Insights response into date-keyed, non-negative daily metrics. */
export function normalizePageInsights(data: PageInsightValue[]): DailyPageMetrics[] {
  const byDate = new Map<string, DailyPageMetrics>();
  const fields = new Map<string, keyof Omit<DailyPageMetrics, "date">>([
    ["page_media_view", "views"],
    ["page_total_media_view_unique", "reach"],
    ["page_actions_post_reactions_total", "reactions"],
  ]);

  for (const metric of data) {
    const field = metric.name ? fields.get(metric.name) : undefined;
    if (!field || !Array.isArray(metric.values)) continue;

    for (const point of metric.values) {
      if (point.value === null || point.value === undefined) continue;
      if (!point.end_time || !/^\\d{4}-\\d{2}-\\d{2}/.test(point.end_time)) continue;
      const date = point.end_time.slice(0, 10);
      const row = byDate.get(date) ?? { date, views: 0, reach: 0, reactions: 0 };
      row[field] = Math.round(sumMetricValue(point.value));
      byDate.set(date, row);
    }
  }

  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

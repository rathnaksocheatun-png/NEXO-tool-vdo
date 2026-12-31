import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizePageInsights } from "../src/lib/analytics";

test("normalizes supported Meta Page Insights metrics by date", () => {
  const rows = normalizePageInsights([
    { name: "page_media_view", values: [{ value: 120, end_time: "2026-12-28T00:00:00+0000" }] },
    { name: "page_total_media_view_unique", values: [{ value: 75, end_time: "2026-12-28T00:00:00+0000" }] },
    { name: "page_actions_post_reactions_total", values: [{ value: { like: 10, love: 3, wow: 2 }, end_time: "2026-12-28T00:00:00+0000" }] },
  ]);
  assert.deepEqual(rows, [{ date: "2026-12-28", views: 120, reach: 75, reactions: 15 }]);
});

test("ignores deprecated/unsupported metrics and malformed dates", () => {
  const rows = normalizePageInsights([
    { name: "page_impressions_unique", values: [{ value: 999, end_time: "2026-12-28T00:00:00Z" }] },
    { name: "page_media_view", values: [{ value: 30, end_time: "not-a-date" }] },
  ]);
  assert.deepEqual(rows, []);
});

test("ignores null values and sorts daily metrics", () => {
  const rows = normalizePageInsights([
    { name: "page_media_view", values: [{ value: "8", end_time: "2026-12-29T00:00:00Z" }] },
    { name: "page_media_view", values: [{ value: null, end_time: "2026-12-28T00:00:00Z" }] },
  ]);
  assert.deepEqual(rows, [{ date: "2026-12-29", views: 8, reach: 0, reactions: 0 }]);
});

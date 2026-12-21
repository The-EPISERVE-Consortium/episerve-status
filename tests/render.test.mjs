import { test } from "node:test";
import assert from "node:assert/strict";
import {
  STALE_MS, isStale, banner, alertsLine, dayColour, lastDays, barSummary, dayLabel,
  compareRelease, specCells, componentsStatus, flowsSummary, flowsStatus, nextUpdate, sourceUrl,
} from "../render.js";

const now = new Date("2026-11-26T18:00:00Z");
const ago = (min) => new Date(now.getTime() - min * 60000).toISOString();
const fresh = (items = { a: { ok: true } }, flows = [{ ok: true }]) => ({
  generated_at: ago(10), items: { "prefect.server": { ok: true }, "prefect.worker": { ok: true },
    "prefect.database": { ok: true }, "prefect.scheduler": { ok: true }, ...items }, flows,
});

test("stale constant is 2.5 hours", () => {
  assert.equal(STALE_MS, 2.5 * 3600 * 1000);
});

test("isStale boundary", () => {
  assert.equal(isStale(ago(149), now), false);
  assert.equal(isStale(ago(151), now), true);
});

test("test_banner_when_data_missing", () => {
  assert.deepEqual(banner(null, now), { level: "missing", text: "Status data unavailable" });
});

test("banner stale wins over down", () => {
  const s = { generated_at: ago(200), items: { a: { ok: false } }, flows: [] };
  assert.deepEqual(banner(s, now), { level: "stale", text: "Status data is outdated" });
});

test("banner down on item or flow", () => {
  assert.deepEqual(banner(fresh({ a: { ok: false } }), now),
    { level: "down", text: "Partial outage" });
  assert.equal(banner(fresh({ a: { ok: true } }, [{ ok: false }]), now).level, "down");
});

test("banner ok", () => {
  assert.deepEqual(banner(fresh({ a: { ok: true } }, [{ ok: true }]), now),
    { level: "ok", text: "All systems operational" });
});

test("banner reports critical alerts, not warnings", () => {
  const withAlerts = (warning, critical) => ({ ...fresh(), alerts: { warning, critical } });
  assert.deepEqual(banner(withAlerts(0, 1), now),
    { level: "critical", text: "Critical alerts active" });
  assert.equal(banner(withAlerts(3, 0), now).level, "ok");
  assert.equal(banner({ ...fresh(), alerts: null }, now).level, "ok");
});

test("banner outage and stale win over critical alerts", () => {
  const alerts = { warning: 0, critical: 1 };
  assert.equal(banner({ ...fresh({ a: { ok: false } }), alerts }, now).text, "Partial outage");
  assert.equal(banner({ ...fresh(), generated_at: ago(200), alerts }, now).level, "stale");
});

test("alertsLine", () => {
  assert.deepEqual(alertsLine({ warning: 1, critical: 0 }),
    { level: "warning", text: "Active alerts: 1 warning, 0 critical" });
  assert.deepEqual(alertsLine({ warning: 0, critical: 2 }),
    { level: "critical", text: "Active alerts: 0 warning, 2 critical" });
  assert.equal(alertsLine({ warning: 1, critical: 1 }).level, "critical");
  assert.equal(alertsLine({ warning: 0, critical: 0 }).level, "ok");
  assert.deepEqual(alertsLine(null),
    { level: "unknown", text: "Active alerts: unknown" });
});

test("dayColour", () => {
  assert.equal(dayColour([24, 24]), "ok");
  assert.equal(dayColour([20, 24]), "partial");
  assert.equal(dayColour([0, 24]), "down");
});

test("test_day_colour_no_samples_is_grey", () => {
  assert.equal(dayColour(undefined), "nodata");
  assert.equal(dayColour([0, 0]), "nodata");
});

test("lastDays", () => {
  const today = new Date("2026-11-26T18:00:00Z");
  const days = lastDays({ k: { "2026-11-26": [1, 1], "2026-11-25": [0, 2] } }, "k", today);
  assert.equal(days.length, 30);
  assert.equal(days[29].date, "2026-11-26");
  assert.equal(days[29].colour, "ok");
  assert.equal(days[28].colour, "down");
  assert.equal(days[0].date, "2026-10-28");
  assert.equal(days[0].colour, "nodata");
  assert.equal(lastDays({}, "missing", today).length, 30);
});

test("barSummary", () => {
  const days = [
    ...Array.from({ length: 28 }, () => ({ colour: "ok" })),
    { colour: "partial" }, { colour: "down" },
  ];
  assert.equal(barSummary(days), "30-day history, 28 of 30 days fully up, 1 partly down, 1 down");
  assert.equal(barSummary([{ colour: "nodata" }, { colour: "ok" }]),
    "2-day history, 1 of 2 days fully up, 1 without data");
});

test("dayLabel", () => {
  assert.equal(dayLabel({ date: "2026-11-25", colour: "ok" }), "2026-11-25: fully up");
  assert.equal(dayLabel({ date: "2026-11-25", colour: "partial" }), "2026-11-25: partly down");
  assert.equal(dayLabel({ date: "2026-11-25", colour: "down" }), "2026-11-25: down");
  assert.equal(dayLabel({ date: "2026-11-25", colour: "nodata" }), "2026-11-25: no data");
});

test("compareRelease compares numerically", () => {
  assert.equal(compareRelease("0.10.0", "0.9.1"), 1);
  assert.equal(compareRelease("0.9.1", "0.10.0"), -1);
  assert.equal(compareRelease("0.7.1", "0.7.1"), 0);
});

const row = (over = {}) => ({
  spec: "model-card",
  github: { release: "0.7.1", versions: ["1"] },
  api: { release: "0.7.1", versions: ["1"] },
  catalog: { releases: ["0.7.1"], valid: 5, total: 5, warnings: 0 },
  ...over,
});

test("spec cells all ok", () => {
  const c = specCells(row(), "0.7.1");
  assert.deepEqual(c.github, { level: "none", text: "v0.7.1 \u00b7 v1" });
  assert.deepEqual(c.api, { level: "ok", text: "0.7.1 \u00b7 v1" });
  assert.deepEqual(c.catalog, { level: "ok", text: "0.7.1 \u00b7 5/5 valid" });
});

test("spec cell api behind by release", () => {
  const c = specCells(row({ api: { release: "0.7.0", versions: ["1"] } }), "0.7.1");
  assert.deepEqual(c.api, { level: "behind", text: "0.7.0 \u00b7 v1 \u00b7 behind" });
});

test("spec cell api behind by versions", () => {
  const c = specCells(row({ api: { release: "0.7.1", versions: ["1"] },
    github: { release: "0.7.1", versions: ["1", "2"] } }), "0.7.1");
  assert.equal(c.github.text, "v0.7.1 \u00b7 v1, v2");
  assert.equal(c.api.level, "behind");
});

test("spec cell catalog warnings and invalid beats behind", () => {
  const w = specCells(row({ catalog: { releases: ["0.7.1"], valid: 5, total: 5, warnings: 3 } }), "0.7.1");
  assert.deepEqual(w.catalog, { level: "ok", text: "0.7.1 \u00b7 5/5 valid (3 with warnings)" });
  const i = specCells(row({ catalog: { releases: ["0.7.0"], valid: 4, total: 5, warnings: 0 } }), "0.7.1");
  assert.deepEqual(i.catalog, { level: "invalid", text: "0.7.0 \u00b7 4/5 valid \u00b7 invalid" });
  const b = specCells(row({ catalog: { releases: ["0.7.0", "0.7.1"], valid: 5, total: 5, warnings: 0 } }), "0.7.1");
  assert.equal(b.catalog.level, "behind");
  assert.equal(b.catalog.text, "0.7.0, 0.7.1 \u00b7 5/5 valid \u00b7 behind");
});

test("spec cell catalog not recorded and null sources", () => {
  const c = specCells(row({ catalog: { recorded: false }, api: null, github: null }), "0.7.1");
  assert.deepEqual(c.catalog, { level: "notrecorded", text: "not recorded" });
  assert.deepEqual(c.api, { level: "unknown", text: "unknown" });
  assert.deepEqual(c.github, { level: "unknown", text: "unknown" });
  assert.deepEqual(specCells(row({ catalog: null }), "0.7.1").catalog, { level: "unknown", text: "unknown" });
});

test("spec cell without latest is unknown, not behind", () => {
  const c = specCells(row({ api: { release: "0.7.0", versions: ["1"] },
    catalog: { releases: ["0.7.0"], valid: 5, total: 5, warnings: 0 } }), null);
  assert.deepEqual(c.api, { level: "unknown", text: "0.7.0 \u00b7 v1" });
    assert.deepEqual(c.catalog, { level: "unknown", text: "0.7.0 \u00b7 5/5 valid" });
});

test("spec cells without specs section", () => {
  const c = specCells(undefined, null);
  for (const k of ["github", "catalog", "api"]) {
    assert.deepEqual(c[k], { level: "unknown", text: "unknown" });
  }
});

test("spec cell api versions compared regardless of order", () => {
  const c = specCells(row({ github: { release: "0.7.1", versions: ["2", "10"] },
    api: { release: "0.7.1", versions: ["10", "2"] } }), "0.7.1");
  assert.equal(c.api.level, "ok");
});

test("spec cell catalog with no models is unknown", () => {
  const c = specCells(row({ catalog: { releases: [], valid: 0, total: 0, warnings: 0 } }), "0.7.1");
  assert.deepEqual(c.catalog, { level: "unknown", text: "unknown" });
});

test("spec cell catalog without releases has no leading separator", () => {
  const c = specCells(row({ catalog: { releases: [], valid: 2, total: 3, warnings: 0 } }), "0.7.1");
  assert.equal(c.catalog.text, "2/3 valid \u00b7 invalid");
});

test("spec cell catalog invalid wins even without latest", () => {
  const c = specCells(row({ catalog: { releases: ["0.7.0"], valid: 4, total: 5, warnings: 0 } }), null);
  assert.equal(c.catalog.level, "invalid");
});

test("components: up when all four are ok", () => {
  const items = {
    "prefect.server": { name: "Server", ok: true }, "prefect.worker": { name: "Worker", ok: true },
    "prefect.database": { name: "Database", ok: true }, "prefect.scheduler": { name: "Scheduler", ok: true },
    "prefect.components": { name: "Components", ok: true },
  };
  assert.deepEqual(componentsStatus(items), { ok: true, text: "up" });
});

test("components: down names the failing parts", () => {
  const items = {
    "prefect.server": { name: "Server", ok: true }, "prefect.worker": { name: "Worker", ok: false },
    "prefect.database": { name: "Database", ok: true }, "prefect.scheduler": { name: "Scheduler", ok: false },
  };
  assert.deepEqual(componentsStatus(items), { ok: false, text: "down (Worker, Scheduler)" });
});

test("components: missing parts count as down", () => {
  assert.deepEqual(componentsStatus({}), { ok: false, text: "down (Server, Worker, Database, Scheduler)" });
});

test("lastDays carries the check counts", () => {
  const today = new Date("2026-11-26T12:00:00Z");
  const days = lastDays({ k: { "2026-11-26": [7, 8] } }, "k", today);
  assert.deepEqual(days.at(-1), { date: "2026-11-26", colour: "partial", ok: 7, total: 8 });
  assert.deepEqual(days.at(-2), { date: "2026-11-25", colour: "nodata", ok: 0, total: 0 });
});

test("dayLabel with hourly check counts", () => {
  assert.equal(dayLabel({ date: "2026-11-25", colour: "ok", ok: 24, total: 24 }),
    "2026-11-25: fully up, all 24 hourly checks OK");
  assert.equal(dayLabel({ date: "2026-11-25", colour: "partial", ok: 21, total: 24 }),
    "2026-11-25: partly down, 21 of 24 hourly checks OK");
  assert.equal(dayLabel({ date: "2026-11-25", colour: "down", ok: 0, total: 24 }),
    "2026-11-25: down, 0 of 24 hourly checks OK");
});

test("dayLabel for today (so far, last check)", () => {
  assert.equal(dayLabel({ date: "2026-11-26", colour: "ok", ok: 8, total: 8 }, "22:05"),
    "2026-11-26: fully up, all 8 hourly checks so far OK, last check 22:05");
  assert.equal(dayLabel({ date: "2026-11-26", colour: "partial", ok: 7, total: 8 }, "22:05"),
    "2026-11-26: partly down, 7 of 8 hourly checks so far OK, last check 22:05");
  assert.equal(dayLabel({ date: "2026-11-26", colour: "ok", ok: 1, total: 1 }, "22:05"),
    "2026-11-26: fully up, 1 hourly check so far, OK, last check 22:05");
  assert.equal(dayLabel({ date: "2026-11-25", colour: "nodata", ok: 0, total: 0 }, "22:05"),
    "2026-11-25: no data");
});

test("flowsSummary: all fine", () => {
  const flows = [
    { name: "b", last_state: "ok", next_run: "x", ok: true },
    { name: "a", last_state: "ok", next_run: "x", ok: true },
  ];
  assert.deepEqual(flowsSummary(flows), { ok: true, total: 2, lastOk: 2, scheduled: 2, errors: [] });
});

test("flowsSummary: reasons, sorted by name", () => {
  const flows = [
    { name: "late", last_state: "ok", next_run: "x", ok: false },
    { name: "failed", last_state: "failed", next_run: "x", ok: false },
    { name: "never", last_state: "none", next_run: "x", ok: false },
    { name: "unscheduled", last_state: "ok", next_run: null, ok: false },
    { name: "fine", last_state: "ok", next_run: "x", ok: true },
  ];
  assert.deepEqual(flowsSummary(flows), {
    ok: false, total: 5, lastOk: 3, scheduled: 4,
    errors: [
      { name: "failed", reason: "last run failed" },
      { name: "late", reason: "late" },
      { name: "never", reason: "never ran" },
      { name: "unscheduled", reason: "not scheduled" },
    ],
  });
});

test("flowsSummary: no flows is not ok", () => {
  assert.deepEqual(flowsSummary(undefined), { ok: false, total: 0, lastOk: 0, scheduled: 0, errors: [] });
});

test("nextUpdate: next :05 UTC after now", () => {
  assert.equal(nextUpdate(new Date("2026-11-26T21:04:59Z")).toISOString(), "2026-11-26T21:05:00.000Z");
  assert.equal(nextUpdate(new Date("2026-11-26T21:05:00Z")).toISOString(), "2026-11-26T22:05:00.000Z");
  assert.equal(nextUpdate(new Date("2026-11-26T23:30:00Z")).toISOString(), "2026-11-27T00:05:00.000Z");
});

test("release comparison handles prereleases and invalid versions", () => {
  assert.equal(compareRelease("0.14.0-rc.1", "0.14.0"), -1);
  assert.equal(compareRelease("0.14.0-rc.2", "0.14.0-rc.10"), -1);
  assert.equal(compareRelease("0.14.0+build", "0.14.0"), 0);
  assert.equal(compareRelease(null, "0.14.0"), null);
});

test("schema comparison accepts supersets and arbitrary ordering", () => {
  const c = specCells(row({ github: { release: "0.7.1", versions: ["v2", "v10"] },
    api: { release: "0.7.1", versions: ["v10", "v2", "1"] } }), "0.7.1");
  assert.equal(c.api.level, "ok");
});

test("malformed spec sources do not discard other cells", () => {
  const c = specCells(row({ github: { release: "0.7.1" }, catalog: { total: 1, valid: 1 } }), "0.7.1");
  assert.equal(c.github.level, "unknown");
  assert.equal(c.api.level, "unknown");
  assert.equal(c.catalog.level, "unknown");
  assert.equal(specCells(row({ api: { versions: ["1"] } }), "0.7.1").api.level, "unknown");
});

test("banner and aggregates agree for missing components and flows", () => {
  const status = fresh();
  delete status.items["prefect.scheduler"];
  assert.equal(componentsStatus(status.items).ok, false);
  assert.equal(banner(status, now).level, "down");
  const failed = fresh({ "prefect.components": { ok: false }, "prefect.flows": { ok: false } });
  assert.equal(componentsStatus(failed.items).ok, false);
  assert.equal(flowsStatus(failed.items, failed.flows).ok, false);
  assert.equal(banner(failed, now).level, "down");
  assert.equal(banner(fresh({}, []), now).level, "down");
});

test("source path accepts only safe relative paths", () => {
  assert.equal(sourceUrl("?src=fixtures/status.json", "fallback"), "fixtures/status.json");
  for (const path of ["../status.json", "/status.json", "a//b", "https://evil.test", "a?b", "a%2fb/../c"]) {
    assert.equal(sourceUrl(`?src=${encodeURIComponent(path)}`, "fallback"), "fallback");
  }
});

test("a required deployment without a schedule reads not scheduled", () => {
  const flow = { name: "maintenance", ok: false, required: true, last_state: "none", next_run: null };
  assert.deepEqual(flowsSummary([flow]).errors, [{ name: "maintenance", reason: "not scheduled" }]);
});

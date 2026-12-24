import test from "node:test";
import assert from "node:assert/strict";
import { formatDate, formatDateTime } from "./formatDate.js";

test("dates are DD MMM YYYY", () => {
  assert.equal(formatDate("2026-09-05"), "05 Sep 2026");
  assert.equal(formatDate("2026-12-23T13:49:00.285"), "23 Dec 2026");
  assert.equal(formatDate(new Date(2026, 0, 1)), "01 Jan 2026");
});

test("empty and unreadable values", () => {
  assert.equal(formatDate(null), "—");
  assert.equal(formatDate("", "-"), "-");
  assert.equal(formatDate("soon"), "soon");
});

test("time is added only when there is one", () => {
  assert.equal(formatDateTime("2026-12-23T13:05:00"), "23 Dec 2026, 1:05 pm");
  assert.equal(formatDateTime("2026-12-23T00:30:00"), "23 Dec 2026, 12:30 am");
  assert.equal(formatDateTime("2026-12-23"), "23 Dec 2026");
  assert.equal(formatDateTime(new Date(2026, 11, 23, 9, 5)), "23 Dec 2026, 9:05 am");
});

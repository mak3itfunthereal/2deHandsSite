import test from "node:test";
import assert from "node:assert/strict";
import { boostUntil, isTopActive } from "../src/utils/boost.ts";

const now = new Date("2026-12-01T12:00:00Z");

test("boostUntil adds the chosen days", () => {
  assert.equal(boostUntil(3, now), "2026-12-04T12:00:00.000Z");
});

test("isTopActive checks the end date", () => {
  assert.equal(isTopActive({}, now), false);
  assert.equal(isTopActive({ top: true }, now), true);
  assert.equal(isTopActive({ top: true, topUntil: "2026-12-04T12:00:00Z" }, now), true);
  assert.equal(isTopActive({ top: true, topUntil: "2026-11-30T12:00:00Z" }, now), false);
});

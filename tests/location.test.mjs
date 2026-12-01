import test from "node:test";
import assert from "node:assert/strict";
import { clampRadius, parsePdokPoint } from "../src/utils/location.ts";

test("clampRadius keeps the distance between 5 and 50 km", () => {
  assert.equal(clampRadius(25), 25);
  assert.equal(clampRadius(100), 50);
  assert.equal(clampRadius(0), 5);
  assert.equal(clampRadius(12), 10);
  assert.equal(clampRadius("abc"), 25);
});

test("parsePdokPoint reads PDOK coordinates (lon first, then lat)", () => {
  assert.deepEqual(parsePdokPoint("POINT(5.1214 52.0907)"), { lat: 52.0907, lon: 5.1214 });
  assert.equal(parsePdokPoint(undefined), null);
  assert.equal(parsePdokPoint("nonsense"), null);
});

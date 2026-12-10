import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { getTileCenterLonLat, getXyzBounds, isEdgeTile } from "./coordinates.js";

const assertLonLat = (
  actual: [number, number],
  expected: [number, number]
) => {
  assert.ok(Math.abs(actual[0] - expected[0]) < 1e-6, `lon ${actual[0]}`);
  assert.ok(Math.abs(actual[1] - expected[1]) < 1e-6, `lat ${actual[1]}`);
};

describe("getTileCenterLonLat", () => {
  it("puts the single zoom 0 tile at the origin", () => {
    assertLonLat(getTileCenterLonLat(0, 0, 0), [0, 0]);
  });

  it("returns the center of a zoom 1 quadrant", () => {
    assertLonLat(getTileCenterLonLat(1, 0, 0), [-90, 66.51326044]);
    assertLonLat(getTileCenterLonLat(1, 1, 1), [90, -66.51326044]);
  });

  it("returns the center of a tile deeper in the grid", () => {
    assertLonLat(getTileCenterLonLat(3, 5, 2), [67.5, 55.77657302]);
  });
});

describe("isEdgeTile", () => {
  it("treats the zoom 0 tile as edge in both directions", () => {
    assert.deepEqual(isEdgeTile(0, 0, 0), { x: true, y: true });
  });

  it("detects first and last columns and rows", () => {
    assert.deepEqual(isEdgeTile(3, 0, 4), { x: true, y: false });
    assert.deepEqual(isEdgeTile(3, 4, 7), { x: false, y: true });
    assert.deepEqual(isEdgeTile(3, 7, 0), { x: true, y: true });
  });

  it("returns false for inner tiles", () => {
    assert.deepEqual(isEdgeTile(3, 3, 4), { x: false, y: false });
  });
});

describe("getXyzBounds", () => {
  it("covers the whole grid for a world bbox", () => {
    const world = { minX: -180, minY: -85, maxX: 180, maxY: 85 };

    assert.deepEqual(getXyzBounds(2, world), {
      minX: 0,
      minY: 0,
      maxX: 3,
      maxY: 3,
    });
  });

  it("covers only the tiles intersecting a small bbox", () => {
    const northEastQuadrant = { minX: 10, minY: 10, maxX: 20, maxY: 20 };

    assert.deepEqual(getXyzBounds(1, northEastQuadrant), {
      minX: 1,
      minY: 0,
      maxX: 1,
      maxY: 0,
    });
  });
});

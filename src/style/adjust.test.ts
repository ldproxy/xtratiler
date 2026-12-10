import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { StyleSpecification } from "@maplibre/maplibre-gl-style-spec";

import { adjustStyle } from "./adjust.js";
import type { TileMatrixSet } from "./index.js";

const webMercator: TileMatrixSet = {
  name: "WebMercatorQuad",
  tileSize: 256,
  zoomDelta: 0,
};
const adv25832: TileMatrixSet = {
  name: "AdV_25832",
  tileSize: 256,
  zoomDelta: -5,
};
const shiftedUp: TileMatrixSet = { name: "Up", tileSize: 256, zoomDelta: 2 };

const styleWithLineWidth = (lineWidth: unknown): StyleSpecification =>
  ({
    version: 8,
    sources: { v: { type: "vector", tiles: ["https://x/WebMercatorQuad/{z}"] } },
    layers: [
      {
        id: "line",
        type: "line",
        source: "v",
        "source-layer": "roads",
        paint: { "line-width": lineWidth },
      },
    ],
  } as StyleSpecification);

const adjustedLineWidth = (lineWidth: unknown, tms: TileMatrixSet) =>
  (adjustStyle(styleWithLineWidth(lineWidth), tms).layers[0] as any).paint[
    "line-width"
  ];

describe("adjustStyle zoom expressions", () => {
  it("shifts the stops of an interpolate expression", () => {
    assert.deepEqual(
      adjustedLineWidth(
        ["interpolate", ["linear"], ["zoom"], 10, 1, 14, 4],
        shiftedUp
      ),
      ["interpolate", ["linear"], ["zoom"], 12, 1, 16, 4]
    );
  });

  it("shifts the stops of a step expression but not its outputs", () => {
    assert.deepEqual(
      adjustedLineWidth(["step", ["zoom"], 1, 10, 3, 14, 5], shiftedUp),
      ["step", ["zoom"], 1, 12, 3, 16, 5]
    );
  });

  it("clamps shifted stops at zoom 0", () => {
    assert.deepEqual(
      adjustedLineWidth(["step", ["zoom"], 1, 3, 2, 8, 3], adv25832),
      ["step", ["zoom"], 1, 0, 2, 3, 3]
    );
  });

  it("shifts the stops of legacy zoom functions", () => {
    assert.deepEqual(
      adjustedLineWidth(
        {
          base: 1.5,
          stops: [
            [10, 1],
            [14, 4],
          ],
        },
        adv25832
      ),
      {
        base: 1.5,
        stops: [
          [5, 1],
          [9, 4],
        ],
      }
    );
  });

  it("ignores properties unknown to the style spec", () => {
    const style = styleWithLineWidth(2);
    (style.layers[0] as any).paint["line-custom"] = ["step", ["zoom"], 1, 10, 2];

    assert.doesNotThrow(() => adjustStyle(style, adv25832));
  });

  it("leaves constant values alone", () => {
    assert.equal(adjustedLineWidth(2, shiftedUp), 2);
  });

  it("leaves expressions alone when the zoom levels match", () => {
    assert.deepEqual(
      adjustedLineWidth(["step", ["zoom"], 1, 10, 3], webMercator),
      ["step", ["zoom"], 1, 10, 3]
    );
  });
});

describe("adjustStyle layers", () => {
  const style = (): StyleSpecification => ({
    version: 8,
    sources: {
      v: { type: "vector", tiles: ["https://x/WebMercatorQuad/{z}"] },
      r: { type: "raster", tiles: ["https://x/raster/{z}"] },
    },
    layers: [
      { id: "bg", type: "background" },
      { id: "img", type: "raster", source: "r" },
      {
        id: "fill",
        type: "fill",
        source: "v",
        "source-layer": "areas",
        minzoom: 8,
        maxzoom: 16,
      },
    ],
  });

  it("drops raster sources and layers", () => {
    const adjusted = adjustStyle(style(), webMercator);

    assert.deepEqual(Object.keys(adjusted.sources), ["v"]);
    assert.deepEqual(
      adjusted.layers.map((layer) => layer.id),
      ["bg", "fill"]
    );
  });

  it("shifts and clamps layer zoom ranges", () => {
    const fill = adjustStyle(style(), adv25832).layers[1];

    assert.equal(fill.minzoom, 3);
    assert.equal(fill.maxzoom, 11);
  });

  it("removes style metadata", () => {
    const adjusted = adjustStyle(
      { ...style(), metadata: { "ldproxy:x": 1 } },
      webMercator
    );

    assert.equal(adjusted.metadata, undefined);
  });
});

describe("adjustStyle vector sources", () => {
  const styleWithSource = (source: object): StyleSpecification =>
    ({ version: 8, sources: { v: source }, layers: [] } as any);

  it("points tile URLs to the target tile matrix set", () => {
    const source: any = adjustStyle(
      styleWithSource({
        type: "vector",
        tiles: ["https://x/tiles/WebMercatorQuad/{z}/{y}/{x}?f=mvt"],
      }),
      adv25832
    ).sources.v;

    assert.deepEqual(source.tiles, [
      "https://x/tiles/AdV_25832/{z}/{y}/{x}?f=mvt",
    ]);
  });

  it("turns a TileJSON url into a tile URL template", () => {
    const source: any = adjustStyle(
      styleWithSource({
        type: "vector",
        url: "https://x/tiles/WebMercatorQuad?f=tilejson",
      }),
      adv25832
    ).sources.v;

    assert.deepEqual(source.tiles, [
      "https://x/tiles/AdV_25832/{z}/{y}/{x}?f=mvt",
    ]);
    assert.equal(source.url, undefined);
  });

  it("shifts and clamps source zoom ranges", () => {
    const source: any = adjustStyle(
      styleWithSource({
        type: "vector",
        tiles: ["https://x/{z}"],
        minzoom: 2,
        maxzoom: 14,
      }),
      adv25832
    ).sources.v;

    assert.equal(source.minzoom, 0);
    assert.equal(source.maxzoom, 9);
  });
});

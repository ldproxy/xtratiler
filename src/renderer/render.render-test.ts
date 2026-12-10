import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pino } from "pino";
import sharp from "sharp";

import { JobParameters, render } from "./index.js";
import { StorageDetect, StorageType } from "../store/index.js";

// Reference images come from Linux (Mesa software rendering), see
// `npm run test:render:docker`. Other platforms render slightly differently.
const updateReferences = process.env.UPDATE_REFERENCES === "true";
const fixtureStore = "test/fixtures/render-store";
const referenceDir = "test/references/render";
const maxDifferingPixels = 0.005;
const maxChannelDelta = 16;

const logger = pino({ level: "silent" });
let storeDir: string;

before(async () => {
  storeDir = await fs.mkdtemp(join(tmpdir(), "xtratiler-render-"));
  await fs.cp(fixtureStore, storeDir, { recursive: true });
});

after(() => fs.rm(storeDir, { recursive: true, force: true }));

const renderTile = async (z: number, x: number, y: number) => {
  const errors: string[] = [];
  const storage: StorageDetect = {
    type: StorageType.DETECT,
    store: storeDir,
    styleRel: "fixture/default.json",
  };
  const job: JobParameters = {
    id: "test",
    api: "fixture",
    tileset: "__all__",
    tmsId: "WebMercatorQuad",
    z,
    minX: x,
    maxX: x,
    minY: y,
    maxY: y,
    ratio: 1,
    concurrency: 1,
    overwrite: true,
    mbtilesForceXyz: false,
    storage,
    agent: true,
    verbosity: 0,
    debugOnlyCompute: false,
    updateProgress: async () => {},
    addError: (error) => errors.push(error),
  };

  await render(job, logger);

  assert.deepEqual(errors, []);

  return fs.readFile(
    join(
      storeDir,
      "resources/tiles/fixture/cache_dyn/__all___default/WebMercatorQuad",
      `${z}/${y}/${x}.png`
    )
  );
};

const rawPixels = (png: Buffer) =>
  sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });

const assertMatchesReference = async (png: Buffer, name: string) => {
  const referencePath = join(referenceDir, `${name}.png`);

  if (updateReferences) {
    await fs.mkdir(referenceDir, { recursive: true });
    await fs.writeFile(referencePath, png);
    return;
  }

  const actual = await rawPixels(png);
  const expected = await rawPixels(await fs.readFile(referencePath));

  assert.equal(actual.info.width, expected.info.width, "width");
  assert.equal(actual.info.height, expected.info.height, "height");

  let differingPixels = 0;
  for (let i = 0; i < actual.data.length; i += 4) {
    for (let channel = 0; channel < 4; channel++) {
      const delta = Math.abs(
        actual.data[i + channel] - expected.data[i + channel]
      );
      if (delta > maxChannelDelta) {
        differingPixels++;
        break;
      }
    }
  }

  const share = differingPixels / (actual.info.width * actual.info.height);
  assert.ok(
    share <= maxDifferingPixels,
    `${name}: ${(share * 100).toFixed(2)}% of pixels differ from ${referencePath}`
  );
};

describe("rendering raster tiles", () => {
  it("renders zoom 0 from a doubled zoom 1 image", async () => {
    const png = await renderTile(0, 0, 0);

    const { width, height } = await sharp(png).metadata();

    assert.deepEqual([width, height], [256, 256]);
    await assertMatchesReference(png, "0_0_0");
  });

  it("renders a tile at the top edge without vertical buffer", async () => {
    await assertMatchesReference(await renderTile(1, 0, 0), "1_0_0");
  });

  it("renders an inner tile with buffer on all sides", async () => {
    await assertMatchesReference(await renderTile(2, 1, 1), "2_1_1");
  });

  it("keeps semi-transparent fills un-premultiplied", async () => {
    const [r, g, b, alpha] = await areaBPixel();

    assert.ok(isClose(alpha, 128), `alpha ${alpha}`);
    assert.ok(
      isClose(r, 0x2c) && isClose(g, 0xa0) && isClose(b, 0x2c),
      `expected the full fill color, got rgb(${r}, ${g}, ${b})`
    );
  });

  it("picks up style changes between jobs in the same process", async () => {
    await areaBPixel();

    const stylePath = join(
      storeDir,
      "values/maplibre-styles/fixture/default.json"
    );
    const original = await fs.readFile(stylePath, "utf8");
    const style = JSON.parse(original);
    style.layers.find((layer: any) => layer.id === "area-b").paint[
      "fill-color"
    ] = "#ff0000";

    try {
      await fs.writeFile(stylePath, JSON.stringify(style));

      const [r, g, b] = await areaBPixel();

      assert.ok(
        isClose(r, 0xff) && isClose(g, 0) && isClose(b, 0),
        `expected the changed fill color, got rgb(${r}, ${g}, ${b})`
      );
    } finally {
      await fs.writeFile(stylePath, original);
    }
  });
});

const isClose = (actual: number, expected: number) =>
  Math.abs(actual - expected) <= 4;

// lon 60, lat -25: inside area b (#2ca02c at 50% opacity) in tile 2/2/2
const areaBPixel = async () => {
  const { data, info } = await rawPixels(await renderTile(2, 2, 2));
  const offset = (73 * info.width + 170) * 4;

  return data.subarray(offset, offset + 4);
};

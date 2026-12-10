import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { gzipSync } from "node:zlib";
import yaml from "js-yaml";
import { pino } from "pino";

import { createStoreFs, createStoreFsExplicit } from "./fs.js";
import { ResourceType } from "./common.js";
import { StorageExplicit, StorageType, Store } from "./index.js";
import { openMbtiles } from "../util/mbtiles.js";

const logger = pino({ level: "silent" });
const api = "vineyards";
const tileset = "__all__";
const style = "default";
const tms = "WebMercatorQuad";
const png = Buffer.from("png-bytes");
const mvt = Buffer.from("mvt-bytes");

let storeDir: string;
let store: Store | undefined;

beforeEach(async () => {
  storeDir = await fs.mkdtemp(join(tmpdir(), "xtratiler-store-"));
});

afterEach(async () => {
  await store?.close();
  store = undefined;
  await fs.rm(storeDir, { recursive: true, force: true });
});

const writeFile = async (path: string, content: string | Buffer) => {
  await fs.mkdir(dirname(path), { recursive: true });
  await fs.writeFile(path, content);
};

const writeProvider = (provider: object) =>
  writeFile(
    join(storeDir, "entities/instances/providers", `${api}-tiles.yml`),
    yaml.dump({ id: `${api}-tiles`, ...provider })
  );

const cacheWithLevels = (cache: object) => ({
  levels: { [tms]: { min: 0, max: 8 } },
  ...cache,
});

const dynamicCacheDir = () =>
  join(storeDir, "resources/tiles", api, "cache_dyn");

const writeMbtiles = async (path: string, z: number, x: number, y: number) => {
  await fs.mkdir(dirname(path), { recursive: true });
  const mbt = await openMbtiles(path, true);
  await mbt.putTile(z, x, y, gzipSync(mvt));
  await mbt.close();
};

const openDetectStore = async (storageHint = "detect") => {
  store = await createStoreFs(storeDir, api, tileset, storageHint, logger);
  return store;
};

// mbtiles writes are only flushed on close, which is when the next run sees them
const reopen = async (open: () => Promise<Store>) => {
  await store?.close();
  return open();
};

describe("store with detected storage", () => {
  it("fails without a tile provider", async () => {
    await assert.rejects(
      openDetectStore(),
      /No tile provider configuration found for id "vineyards-tiles"/
    );
  });

  it("fails without a seeded cache", async () => {
    await writeProvider({
      caches: [
        cacheWithLevels({
          type: "DYNAMIC",
          storage: "PER_TILE",
          seeded: false,
        }),
      ],
    });

    await assert.rejects(openDetectStore(), /No seeded tile cache found/);
  });

  it("resolves styles in the maplibre styles directory", async () => {
    await writeProvider({
      caches: [cacheWithLevels({ type: "DYNAMIC", storage: "PER_TILE" })],
    });
    const store = await openDetectStore();

    assert.equal(
      store.path(ResourceType.Style, `${api}/${style}.json`),
      join(storeDir, "values/maplibre-styles", api, `${style}.json`)
    );
  });

  describe("PER_TILE", () => {
    beforeEach(() =>
      writeProvider({
        caches: [cacheWithLevels({ type: "DYNAMIC", storage: "PER_TILE" })],
      })
    );

    it("writes raster tiles as png files next to the vector tiles", async () => {
      const store = await openDetectStore();

      assert.equal(await store.hasTile(style, tms, 3, 5, 2, false), false);
      await store.writeTile(style, tms, 3, 5, 2, png, false);

      assert.equal(await store.hasTile(style, tms, 3, 5, 2, false), true);
      assert.deepEqual(
        await fs.readFile(
          join(dynamicCacheDir(), `${tileset}_${style}`, tms, "3/2/5.png")
        ),
        png
      );
    });

    it("reads vector tiles from the tileset directory", async () => {
      await writeFile(join(dynamicCacheDir(), tileset, tms, "2/1/3"), mvt);
      const store = await openDetectStore();

      assert.deepEqual(
        await store.read(ResourceType.Tile, `${tms}/2/1/3`),
        mvt
      );
    });

    it("looks up the cache one level above the raster zoom level", async () => {
      const store = await openDetectStore();

      await store.writeTile(style, tms, 9, 0, 0, png, false);
      await assert.rejects(
        store.writeTile(style, tms, 10, 0, 0, png, false),
        /No cache found for tms "WebMercatorQuad" and level "10"/
      );
    });
  });

  describe("MBTILES", () => {
    beforeEach(() =>
      writeProvider({
        caches: [cacheWithLevels({ type: "DYNAMIC", storage: "MBTILES" })],
      })
    );

    it("writes raster tiles into one mbtiles file per tile matrix set", async () => {
      const store = await openDetectStore();

      assert.equal(await store.hasTile(style, tms, 3, 5, 2, false), false);
      await store.writeTile(style, tms, 3, 5, 2, png, false);

      const reopened = await reopen(openDetectStore);
      assert.equal(await reopened.hasTile(style, tms, 3, 5, 2, false), true);
      assert.ok(
        existsSync(
          join(dynamicCacheDir(), `${tileset}_${style}`, `${tms}.mbtiles`)
        )
      );
    });

    it("finds tiles written with the xyz scheme", async () => {
      const store = await openDetectStore();

      await store.writeTile(style, tms, 3, 5, 2, png, true);

      const reopened = await reopen(openDetectStore);
      assert.equal(await reopened.hasTile(style, tms, 3, 5, 2, true), true);
      assert.equal(await reopened.hasTile(style, tms, 3, 5, 5, true), false);
    });

    it("reads gzipped vector tiles from the tileset mbtiles", async () => {
      await writeMbtiles(
        join(dynamicCacheDir(), tileset, `${tms}.mbtiles`),
        2,
        3,
        1
      );
      const store = await openDetectStore();

      assert.deepEqual(
        await store.read(ResourceType.Tile, `${tms}/2/1/3`),
        mvt
      );
    });
  });

  describe("PER_JOB", () => {
    beforeEach(() =>
      writeProvider({
        seeding: { jobSize: "S" },
        caches: [cacheWithLevels({ type: "DYNAMIC", storage: "PER_JOB" })],
      })
    );

    it("writes raster tiles into one mbtiles file per job partition", async () => {
      const store = await openDetectStore();

      await store.writeTile(style, tms, 6, 20, 3, png, false);

      const reopened = await reopen(openDetectStore);
      assert.equal(await reopened.hasTile(style, tms, 6, 20, 3, false), true);
      assert.ok(
        existsSync(
          join(
            dynamicCacheDir(),
            `${tileset}_${style}`,
            tms,
            "6_0-15_16-31.mbtiles"
          )
        )
      );
    });

    it("treats a missing job partition as a missing vector tile", async () => {
      const store = await openDetectStore();

      assert.equal(
        await store.read(ResourceType.Tile, `${tms}/6/3/20`),
        undefined
      );
    });
  });

  it("uses the first finished stage of an immutable cache", async () => {
    await writeProvider({
      caches: [cacheWithLevels({ type: "IMMUTABLE", storage: "PER_TILE" })],
    });
    const immutableDir = join(storeDir, "resources/tiles", api, "cache_imm");
    await writeFile(join(immutableDir, "stage-b", ".staging"), "");
    await writeFile(join(immutableDir, "stage-a", tileset, tms, "0/0/0"), mvt);
    const store = await openDetectStore();

    assert.deepEqual(await store.read(ResourceType.Tile, `${tms}/0/0/0`), mvt);
  });
});

describe("store with explicit storage", () => {
  const openExplicitStore = async (storage: Partial<StorageExplicit>) => {
    store = await createStoreFsExplicit(
      storeDir,
      api,
      {
        type: StorageType.EXPLICIT,
        store: storeDir,
        jobSize: 0,
        style: `styles/${style}.json`,
        ...storage,
      } as StorageExplicit,
      logger
    );
    return store;
  };

  it("resolves the style relative to the store", async () => {
    const store = await openExplicitStore({
      tileStorage: "PER_TILESET",
      vector: "vector.mbtiles",
      raster: "raster.mbtiles",
    });

    assert.equal(
      store.path(ResourceType.Style, "ignored"),
      join(storeDir, "styles", `${style}.json`)
    );
  });

  describe("PER_TILE", () => {
    const storage = {
      tileStorage: "PER_TILE",
      vector: "vector/{row}/{col}.mvt",
      raster: "raster/{row}/{col}.png",
    };

    it("writes raster tiles to the row/col template", async () => {
      const store = await openExplicitStore(storage);

      assert.equal(await store.hasTile(style, tms, 3, 5, 2, false), false);
      await store.writeTile(style, tms, 3, 5, 2, png, false);

      assert.equal(await store.hasTile(style, tms, 3, 5, 2, false), true);
      assert.deepEqual(
        await fs.readFile(join(storeDir, "raster/2/5.png")),
        png
      );
    });

    it("reads vector tiles from the row/col template", async () => {
      await writeFile(join(storeDir, "vector/1/3.mvt"), mvt);
      const store = await openExplicitStore(storage);

      assert.deepEqual(
        await store.read(ResourceType.Tile, `${tms}/2/1/3`),
        mvt
      );
    });

    it("reads vector tiles from the first existing alternative", async () => {
      await writeFile(join(storeDir, "second/1/3.mvt"), mvt);
      const store = await openExplicitStore({
        ...storage,
        vector: "[first/{row}/{col}.mvt,second/{row}/{col}.mvt]",
      });

      assert.deepEqual(
        await store.read(ResourceType.Tile, `${tms}/2/1/3`),
        mvt
      );
    });
  });

  describe("PER_TILESET", () => {
    it("writes raster tiles into the raster mbtiles", async () => {
      const open = () =>
        openExplicitStore({
          tileStorage: "PER_TILESET",
          vector: "vector.mbtiles",
          raster: "raster/out.mbtiles",
        });
      const store = await open();

      await store.writeTile(style, tms, 3, 5, 2, png, false);

      const reopened = await reopen(open);
      assert.equal(await reopened.hasTile(style, tms, 3, 5, 2, false), true);
      assert.ok(existsSync(join(storeDir, "raster/out.mbtiles")));
    });

    it("reads vector tiles from the vector mbtiles", async () => {
      await writeMbtiles(join(storeDir, "vector.mbtiles"), 2, 3, 1);
      const store = await openExplicitStore({
        tileStorage: "PER_TILESET",
        vector: "vector.mbtiles",
        raster: "raster.mbtiles",
      });

      assert.deepEqual(
        await store.read(ResourceType.Tile, `${tms}/2/1/3`),
        mvt
      );
    });
  });

  describe("PER_JOB", () => {
    it("reads vector tiles from the job partition", async () => {
      await writeMbtiles(
        join(storeDir, "vector/6_0-15_16-31.mbtiles"),
        6,
        20,
        3
      );
      const store = await openExplicitStore({
        tileStorage: "PER_JOB",
        jobSize: 256,
        vector: "vector/{partition}.mbtiles",
        raster: "raster.mbtiles",
      });

      assert.deepEqual(
        await store.read(ResourceType.Tile, `${tms}/6/3/20`),
        mvt
      );
    });
  });
});

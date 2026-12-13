import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { findTilesetFileRasterProvider } from "./provider.js";

describe("findTilesetFileRasterProvider", () => {
  let storeDir: string;

  beforeEach(async () => {
    storeDir = await fs.mkdtemp(join(tmpdir(), "xtratiler-store-"));
  });

  afterEach(async () => {
    await fs.rm(storeDir, { recursive: true, force: true });
  });

  const writeProvider = async (api: string, yaml: string) => {
    const dir = join(storeDir, "entities/instances/providers");
    await fs.mkdir(dir, { recursive: true });
    const path = join(dir, `${api}-tiles.yml`);
    await fs.writeFile(path, yaml);
    return path;
  };

  const provider = (storage: string, extra = "") => `
id: x-tiles
rasterTilesets:
  default: {}
caches:
${extra}  - type: DYNAMIC
    storage: ${storage}
    levels:
      WebMercatorQuad: { min: 0, max: 5 }
`;

  it("finds a raster provider stored per tileset", async () => {
    const path = await writeProvider("a", provider("PER_TILESET"));

    assert.equal(await findTilesetFileRasterProvider(storeDir), path);
  });

  it("treats MBTILES like PER_TILESET", async () => {
    const path = await writeProvider("a", provider("MBTILES"));

    assert.equal(await findTilesetFileRasterProvider(storeDir), path);
  });

  it("ignores PER_JOB and PER_TILE storage", async () => {
    await writeProvider("a", provider("PER_JOB"));
    await writeProvider("b", provider("PER_TILE"));

    assert.equal(await findTilesetFileRasterProvider(storeDir), undefined);
  });

  it("ignores providers without raster tilesets", async () => {
    await writeProvider(
      "a",
      provider("PER_TILESET").replace("rasterTilesets:\n  default: {}\n", "")
    );

    assert.equal(await findTilesetFileRasterProvider(storeDir), undefined);
  });

  it("only looks at the first seeded cache", async () => {
    const unseeded = `  - type: DYNAMIC
    storage: PER_TILESET
    seeded: false
`;
    await writeProvider("a", provider("PER_JOB", unseeded));

    assert.equal(await findTilesetFileRasterProvider(storeDir), undefined);
  });

  it("finds nothing in an empty store", async () => {
    assert.equal(await findTilesetFileRasterProvider(storeDir), undefined);
  });
});

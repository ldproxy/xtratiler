import { asyncForEach } from "modern-async";

import { createImageRenderer, ImageRenderer } from "./image.js";
import { getTileCenterLonLat, isEdgeTile } from "../util/coordinates.js";
import { JobContext } from "./index.js";
import { createAssetReader } from "../store/assets.js";

let shouldBreak = false;
process.on("SIGINT", () => (shouldBreak = true));
process.on("SIGTERM", () => (shouldBreak = true));

export const renderTiles = async (jobContext: JobContext) => {
  const {
    store,
    style,
    ratio,
    z,
    minX,
    maxX,
    minY,
    maxY,
    logger,
    incProgress,
  } = jobContext;
  const imageRenderer = createImageRenderer(
    style.spec,
    createAssetReader(store, logger),
    ratio
  );

  const iterator = function* (): Generator<[number, number]> {
    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        yield [x, y];
      }
    }
  };

  try {
    await asyncForEach(
      iterator(),
      async (xy: [number, number]) => {
        if (shouldBreak) {
          throw new Error("Rendering interrupted by signal");
        }
        await renderTile(z, xy[0], xy[1], imageRenderer, jobContext);
        incProgress();
      },
      1 //concurrency
    );
  } finally {
    imageRenderer.release();
  }
};

const renderTile = async (
  z: number,
  x: number,
  y: number,
  imageRenderer: ImageRenderer,
  {
    style,
    store,
    tms,
    ratio,
    overwrite,
    mbtilesForceXyz,
    debugOnlyCompute,
    logger,
    tracer,
    addError,
  }: JobContext
) => {
  return await tracer.startActiveSpan(
    "renderTile",
    { attributes: { x, y, overwrite } },
    async (span) => {
      if (!overwrite && !debugOnlyCompute) {
        let exists = false;
        try {
          exists = await store.hasTile(
            style.id,
            tms.name,
            z,
            x,
            y,
            mbtilesForceXyz
          );
        } catch (e) {
          exists = false;
        }
        if (exists) {
          logger.debug(`Tile ${z}/${y}/${x} already exists, skipping`);
          span.end();

          return;
        }
      }

      logger.debug(
        `Rendering tile ${z}/${y}/${x} with size ${tms.tileSize * ratio}px`
      );

      try {
        const resultEdgeTile = isEdgeTile(z, x, y);
        const bufferX = z === 0 ? 0 : tms.tileSize;
        const bufferY = z === 0 || resultEdgeTile.y ? 0 : tms.tileSize;

        const png = await imageRenderer.renderImage(
          {
            zoom: z - 1,
            center: getTileCenterLonLat(z, x, y),
            width: tms.tileSize + bufferX * 2,
            height: tms.tileSize + bufferY * 2,
            bufferX,
            bufferY,
          },
          logger,
          tracer
        );

        if (!debugOnlyCompute) {
          await store.writeTile(
            style.id,
            tms.name,
            z,
            x,
            y,
            png,
            mbtilesForceXyz
          );
        }
      } catch (e) {
        logger.warn("Error rendering tile %s/%s/%s: %s", z, y, x, e);
        addError(`${e} [${z}/${y}/${x}]`);
      } finally {
        span.end();
      }
    }
  );
};

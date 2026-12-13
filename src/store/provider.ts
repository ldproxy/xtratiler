import fs from "fs/promises";
import fss from "fs";
import { join } from "path";
import { FileHound, FileType, applyFilterSync, glob } from "filehound";
import { load } from "js-yaml";

import { Cache, ResourceType, resourceTypeToDir } from "./common.js";
import { Logger } from "../util/logger.js";

// filehound fails on an empty path list, e.g. when the store path is wrong
const findEntityFiles = async (
  storeDir: string,
  pattern: string
): Promise<string[]> => {
  const entityDirs = [
    join(storeDir, `entities/instances`),
    join(storeDir, `store/entities`),
  ].filter(fss.existsSync);

  if (entityDirs.length === 0) {
    return [];
  }

  return FileHound.create().paths(entityDirs).match(glob(`**/${pattern}`)).find();
};

const findEntityPath = (storeDir: string, entityId: string) =>
  findEntityFiles(storeDir, `${entityId}.yml`);

export const findEntityPaths = (storeDir: string) =>
  findEntityFiles(storeDir, `*-tiles.yml`);

export const getProvider = async (
  storeDir: string,
  id: string,
  logger: Logger
): Promise<any> => {
  const providerFile = await findEntityPath(storeDir, id);

  if (providerFile.length === 0) {
    throw new Error(`No tile provider configuration found for id "${id}".`);
  }

  logger.debug(`Tile provider: ${providerFile[0]}`);

  const providerYaml = await fs.readFile(providerFile[0], "utf8");
  const provider: any = load(providerYaml);

  return provider;
};

export const getProviderByPath = async (providerFile: string): Promise<any> => {
  const providerYaml = await fs.readFile(providerFile, "utf8");
  const provider: any = load(providerYaml);

  return provider;
};

const TILESET_FILE_STORAGES = ["MBTILES", "PER_TILESET"];

/**
 * Path of the first tile provider whose raster tiles go into one mbtiles file
 * per tileset. A job holds an exclusive lock on that file until it finishes,
 * so a concurrent job writing to the same file fails with SQLITE_BUSY.
 * Only the first seeded cache is considered, as in getCaches.
 */
export const findTilesetFileRasterProvider = async (
  storeDir: string
): Promise<string | undefined> => {
  for (const providerPath of await findEntityPaths(storeDir)) {
    const provider = await getProviderByPath(providerPath);
    const seededCache = ((provider.caches as any[]) ?? []).find(
      (cache) => cache.seeded !== false
    );

    if (
      provider.rasterTilesets &&
      TILESET_FILE_STORAGES.includes(seededCache?.storage)
    ) {
      return providerPath;
    }
  }

  return undefined;
};

const tileCacheDir = async (
  storeDir: string,
  api: string,
  immutable: boolean,
  mbtiles: boolean
): Promise<string> => {
  const path = join(
    storeDir,
    resourceTypeToDir[ResourceType.Tile],
    api,
    immutable ? "cache_imm" : "cache_dyn"
  );

  if (immutable) {
    const stages = await FileHound.create()
      .paths(path)
      .type(FileType.DIRECTORY)
      .depth(1)
      .match(
        applyFilterSync(
          (dir) => !fss.existsSync(join(dir.getAbsolutePath(), ".staging"))
        )
      )
      .find();
    return stages[0] || path;
  }

  return path;
};

const fanoutLevels = async (
  storeDir: string,
  api: string,
  tms: string,
  type: string,
  storage: string,
  levels: { min: number; max: number },
  hasRaster: boolean
): Promise<Cache[]> =>
  Promise.all(
    new Array(levels.max - levels.min + 1)
      .fill(1)
      .map((d, i) => i + levels.min)
      .map(async (level) => {
        return {
          tms,
          level,
          storage,
          path: await tileCacheDir(
            storeDir,
            api,
            type === "IMMUTABLE",
            storage === "MBTILES"
          ),
          hasRaster,
        };
      })
  );

const fanoutTms = async (
  storeDir: string,
  api: string,
  type: string,
  storage: string,
  levels: { [tms: string]: { min: number; max: number } },
  hasRaster: boolean
): Promise<Cache[]> =>
  (
    await Promise.all(
      Object.keys(levels).flatMap(async (tms) =>
        fanoutLevels(storeDir, api, tms, type, storage, levels[tms], hasRaster)
      )
    )
  ).flat();

export const getCaches = async (
  storeDir: string,
  api: string,
  provider: any
): Promise<Cache[]> =>
  (
    await Promise.all(
      ((provider.caches as any[]) || [])
        .filter((cache) => cache.seeded !== false)
        .slice(0, 1)
        .flatMap(async (cache) => {
          return await fanoutTms(
            storeDir,
            api,
            cache.type,
            cache.storage,
            cache.levels,
            !!provider.rasterTilesets
          );
        })
    )
  ).flat();

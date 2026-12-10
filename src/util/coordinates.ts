import { SphericalMercator } from "@mapbox/sphericalmercator";

// Tile centers are size-independent, so any fixed grid size works.
const gridTileSize = 256;
const mercator = new SphericalMercator({ size: gridTileSize });

/**
 * Get center of tile [lon, lat]
 * @param {number} zoom - zoom level
 * @param {number} x - tile column
 * @param {number} y - tile row
 */
export const getTileCenterLonLat = (
  zoom: number,
  x: number,
  y: number
): [number, number] => {
  const pxCenterX = (x + 0.5) * gridTileSize;
  const pxCenterY = (y + 0.5) * gridTileSize;

  return mercator.ll([pxCenterX, pxCenterY], zoom);
};

/**
 * Check if tile is at the edge of the grid
 * @param {number} zoom - zoom level
 * @param {number} x - tile column
 * @param {number} y - tile row
 */
export const isEdgeTile = (
  zoom: number,
  x: number,
  y: number
): { x: boolean; y: boolean } => {
  const numTiles = Math.pow(2, zoom);
  let isEdgeTile = { x: false, y: false };

  if (x == 0 || x == numTiles - 1) {
    isEdgeTile.x = true;
  }
  if (y == 0 || y == numTiles - 1) {
    isEdgeTile.y = true;
  }
  //logger.debug("Is edge tile: ", isEdgeTile);

  return isEdgeTile;
};

export type Bounds = { minX: number; maxX: number; minY: number; maxY: number };

export const getXyzBounds = (zoom: number, bbox: Bounds): Bounds => {
  return mercator.xyz([bbox.minX, bbox.minY, bbox.maxX, bbox.maxY], zoom);
};

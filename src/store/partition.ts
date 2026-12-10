const tilesPerJob: { [sizeLetter: string]: number } = {
  S: 256,
  M: 1024,
  L: 16384,
  XL: 65536,
};

export const getJobSize = (sizeLetter: string | undefined): number =>
  tilesPerJob[sizeLetter ?? "M"] ?? tilesPerJob.M;

/**
 * Name of the PER_JOB mbtiles file that holds tile z/y/x. Levels small enough
 * to fit into a single job are stored as one file per level.
 */
export const getPartition = (
  jobSize: number,
  z: number,
  x: number,
  y: number
): string => {
  const tilesPerSide = Math.sqrt(jobSize);
  const lastSinglePartitionLevel = Math.log2(tilesPerSide);

  if (z <= lastSinglePartitionLevel) {
    return `${z}`;
  }

  const [rowMin, rowMax] = partitionRange(y, tilesPerSide);
  const [colMin, colMax] = partitionRange(x, tilesPerSide);

  return `${z}_${rowMin}-${rowMax}_${colMin}-${colMax}`;
};

const partitionRange = (index: number, size: number): [number, number] => {
  const min = Math.floor(index / size) * size;

  return [min, min + size - 1];
};

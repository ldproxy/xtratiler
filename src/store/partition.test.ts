import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { getJobSize, getPartition } from "./partition.js";

describe("getJobSize", () => {
  it("maps size letters to tiles per job", () => {
    assert.equal(getJobSize("S"), 256);
    assert.equal(getJobSize("M"), 1024);
    assert.equal(getJobSize("L"), 16384);
    assert.equal(getJobSize("XL"), 65536);
  });

  it("defaults to M for missing or unknown letters", () => {
    assert.equal(getJobSize(undefined), 1024);
    assert.equal(getJobSize(""), 1024);
    assert.equal(getJobSize("XXL"), 1024);
  });
});

describe("getPartition", () => {
  it("uses one partition per level while the level fits into a single job", () => {
    assert.equal(getPartition(1024, 0, 0, 0), "0");
    assert.equal(getPartition(1024, 5, 31, 31), "5");
  });

  it("splits larger levels into square blocks of rows and columns", () => {
    assert.equal(getPartition(1024, 6, 0, 0), "6_0-31_0-31");
    assert.equal(getPartition(1024, 6, 40, 70), "6_64-95_32-63");
  });

  it("names partitions row range first, then column range", () => {
    assert.equal(getPartition(256, 5, 31, 0), "5_0-15_16-31");
  });

  it("derives the block size from the job size", () => {
    assert.equal(getPartition(256, 4, 15, 15), "4");
    assert.equal(getPartition(16384, 8, 200, 100), "8_0-127_128-255");
    assert.equal(getPartition(65536, 9, 300, 10), "9_0-255_256-511");
  });
});

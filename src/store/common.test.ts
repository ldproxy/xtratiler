import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { ResourceType, getResourceType } from "./common.js";

describe("getResourceType", () => {
  it("maps MapLibre resource kinds to store resource types", () => {
    assert.equal(getResourceType(1), ResourceType.Style);
    assert.equal(getResourceType(2), ResourceType.TileJson);
    assert.equal(getResourceType(3), ResourceType.Tile);
  });

  it("treats glyphs, sprite images and sprite json as API resources", () => {
    assert.equal(getResourceType(4), ResourceType.ApiResource);
    assert.equal(getResourceType(5), ResourceType.ApiResource);
    assert.equal(getResourceType(6), ResourceType.ApiResource);
  });

  it("rejects unknown kinds", () => {
    assert.throws(() => getResourceType(0), /Unknown resource kind: 0/);
  });
});

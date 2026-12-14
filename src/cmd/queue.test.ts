import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { GenModel } from "../../vendor/xtralink/genffi.config.ts";
import { redactQueueUrl, toQueueConfiguration } from "./queue.js";

const { Queue } = GenModel.Enums;
const executor = "xtratiler-test-1";

describe("toQueueConfiguration", () => {
  it("connects to the ldproxy RPC endpoint for http URLs", () => {
    const config = toQueueConfiguration("http://ldproxy:7081/", { executor, cluster: "c1" });

    assert.deepEqual(config, {
      concurrency: 1,
      executor,
      cluster: "c1",
      queue: Queue.RPC,
      redis: [],
      rpcUrl: "http://ldproxy:7081/api/jobs/rpc",
    });
  });

  it("connects to a single Redis node with defaults", () => {
    const config = toQueueConfiguration("redis://redis", { executor });

    assert.equal(config.queue, Queue.REDIS);
    assert.deepEqual(config.redis, ["redis:6379"]);
    assert.equal(config.redisDb, 0);
    assert.equal(config.redisClusterMode, false);
    assert.equal(config.redisUser, undefined);
    assert.equal(config.redisTls, undefined);
    assert.equal(config.rpcUrl, undefined);
  });

  it("takes user, database and password", () => {
    const config = toQueueConfiguration("redis://xtra%40tiler@redis:6380/3", {
      executor,
      redisPassword: "secret",
    });

    assert.deepEqual(config.redis, ["redis:6380"]);
    assert.equal(config.redisUser, "xtra@tiler");
    assert.equal(config.redisDb, 3);
    assert.equal(config.redisPassword, "secret");
  });

  it("lists every host of a cluster", () => {
    const config = toQueueConfiguration("redis://r1:7000,r2,[::1]:7002", { executor });

    assert.deepEqual(config.redis, ["r1:7000", "r2:6379", "[::1]:7002"]);
  });

  it("switches a single address to cluster mode", () => {
    const config = toQueueConfiguration("redis://redis?cluster=true", { executor });

    assert.equal(config.redisClusterMode, true);
  });

  it("turns on TLS for rediss, with or without files", () => {
    assert.deepEqual(toQueueConfiguration("rediss://redis", { executor }).redisTls, {
      ca: undefined,
      cert: undefined,
      key: undefined,
    });

    const config = toQueueConfiguration("rediss://redis", {
      executor,
      redisTlsCa: "ca.pem",
      redisTlsCert: "cert.pem",
      redisTlsKey: "key.pem",
    });
    assert.deepEqual(config.redisTls, { ca: "ca.pem", cert: "cert.pem", key: "key.pem" });
  });

  it("rejects a password in the URL", () => {
    assert.throws(
      () => toQueueConfiguration("redis://user:secret@redis", { executor }),
      /must not be part of the queue URL/
    );
  });

  it("rejects invalid Redis URLs", () => {
    assert.throws(() => toQueueConfiguration("redis://redis/db1", { executor }), /must be a number/);
    assert.throws(() => toQueueConfiguration("redis://redis?foo=1", { executor }), /Unsupported Redis URL parameter/);
    assert.throws(() => toQueueConfiguration("redis://r1,,r2", { executor }), /empty host/);
  });

  it("rejects Redis options that do not apply", () => {
    assert.throws(
      () => toQueueConfiguration("redis://redis", { executor, redisTlsCa: "ca.pem" }),
      /need a rediss:\/\/ queue URL/
    );
    assert.throws(
      () => toQueueConfiguration("http://ldproxy", { executor, redisPassword: "secret" }),
      /need a redis/
    );
  });

  it("rejects unknown schemes", () => {
    assert.throws(() => toQueueConfiguration("amqp://mq", { executor }), /Unsupported queue URL/);
  });
});

describe("redactQueueUrl", () => {
  it("hides credentials", () => {
    assert.equal(redactQueueUrl("redis://user@redis:6379/1"), "redis://***@redis:6379/1");
    assert.equal(redactQueueUrl("http://ldproxy:7081"), "http://ldproxy:7081");
  });
});

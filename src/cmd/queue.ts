import { GenModel } from "../../vendor/xtralink/genffi.config.ts";

type QueueConfiguration = GenModel.Config.QueueConfiguration;
type RedisTls = GenModel.Config.RedisTls;

export type QueueOptions = {
  executor: string;
  cluster?: string;
  redisPassword?: string;
  redisTlsCa?: string;
  redisTlsCert?: string;
  redisTlsKey?: string;
};

const RPC_PATH = "/api/jobs/rpc";
const REDIS_DEFAULT_PORT = 6379;
const REDIS_URL =
  /^(?<scheme>rediss?):\/\/(?:(?<userinfo>[^@/]*)@)?(?<hosts>[^/?#]+)(?:\/(?<db>[^?#]*))?(?:\?(?<query>[^#]*))?$/;

export const isRedisUrl = (queueUrl: string) => /^rediss?:\/\//.test(queueUrl);

// The scheme of the queue URL picks the backend: http(s) is ldproxy's JSON-RPC
// endpoint, redis(s) the Redis queue ldproxy shares through xtralink.
export const toQueueConfiguration = (
  queueUrl: string,
  options: QueueOptions
): QueueConfiguration => {
  const base = {
    concurrency: 1,
    executor: options.executor,
    cluster: options.cluster,
  };

  if (isRedisUrl(queueUrl)) {
    return { ...base, queue: GenModel.Enums.Queue.REDIS, ...parseRedisUrl(queueUrl, options) };
  }

  if (/^https?:\/\//.test(queueUrl)) {
    rejectRedisOptions(options);
    return {
      ...base,
      queue: GenModel.Enums.Queue.RPC,
      redis: [],
      rpcUrl: queueUrl.replace(/\/+$/, "") + RPC_PATH,
    };
  }

  throw new Error(
    `Unsupported queue URL ${queueUrl}, expected http(s):// for ldproxy or redis(s):// for Redis`
  );
};

const parseRedisUrl = (queueUrl: string, options: QueueOptions) => {
  const parts = REDIS_URL.exec(queueUrl)?.groups;
  if (!parts) {
    throw new Error(`Invalid Redis URL: ${redactQueueUrl(queueUrl)}`);
  }

  const redis = parts.hosts.split(",").map(withDefaultPort);
  const redisDb = parseDb(parts.db);
  const redisClusterMode = parseQuery(parts.query);
  const redisUser = parseUser(parts.userinfo);
  const redisTls = parts.scheme === "rediss" ? tlsFiles(options) : undefined;

  if (!redisTls && hasTlsOptions(options)) {
    throw new Error("Redis TLS options need a rediss:// queue URL");
  }

  return {
    redis,
    redisClusterMode,
    redisDb,
    redisUser,
    redisPassword: options.redisPassword,
    redisTls,
  };
};

const withDefaultPort = (host: string) => {
  if (host === "") {
    throw new Error("Redis URL has an empty host");
  }
  return /:\d+$/.test(host) ? host : `${host}:${REDIS_DEFAULT_PORT}`;
};

const parseDb = (db: string | undefined) => {
  if (db === undefined || db === "") {
    return 0;
  }
  if (!/^\d+$/.test(db)) {
    throw new Error(`Redis database must be a number, got ${db}`);
  }
  return parseInt(db, 10);
};

const parseQuery = (query: string | undefined) => {
  let clusterMode = false;

  for (const [key, value] of new URLSearchParams(query ?? "")) {
    if (key !== "cluster" || !["true", "false"].includes(value)) {
      throw new Error(`Unsupported Redis URL parameter ${key}=${value}, only cluster=true|false is known`);
    }
    clusterMode = value === "true";
  }

  return clusterMode;
};

// A password in the URL would show up in the process list and in logs.
const parseUser = (userinfo: string | undefined) => {
  if (userinfo === undefined || userinfo === "") {
    return undefined;
  }
  if (userinfo.includes(":")) {
    throw new Error(
      "Redis password must not be part of the queue URL, use --redis-password-file or XTRATILER_REDIS_PASSWORD"
    );
  }
  return decodeURIComponent(userinfo);
};

const tlsFiles = (options: QueueOptions): RedisTls => ({
  ca: options.redisTlsCa,
  cert: options.redisTlsCert,
  key: options.redisTlsKey,
});

const hasTlsOptions = (options: QueueOptions) =>
  Boolean(options.redisTlsCa || options.redisTlsCert || options.redisTlsKey);

const rejectRedisOptions = (options: QueueOptions) => {
  if (options.redisPassword || hasTlsOptions(options)) {
    throw new Error("Redis options need a redis:// or rediss:// queue URL");
  }
};

export const redactQueueUrl = (queueUrl: string) =>
  queueUrl.replace(/^([a-z]+:\/\/)[^@/]*@/, "$1***@");

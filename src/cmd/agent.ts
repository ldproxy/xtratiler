import { Argv, ArgumentsCamelCase } from "yargs";
import cluster from "node:cluster";
import { availableParallelism, hostname } from "node:os";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { GlobalArgs } from "../index.js";
import { Logger, createLogger } from "../util/logger.js";
import { JobParameters, render } from "../renderer/index.js";
import { StorageExplicit, StorageType } from "../store/index.js";
import { findTilesetFileRasterProvider } from "../store/provider.js";
import { GenModel } from "../../vendor/xtralink/genffi.config.ts";

type PartialJob = GenModel.Config.PartialJob;
type JobResult = GenModel.Config.JobResult;

export type AgentArgs = GlobalArgs & {
  queueUrl: string;
  store: string;
  ratio: 1 | 2 | 4 | 8;
  concurrency: 1 | 2 | 4 | 8 | 16 | 32;
  fileLog: boolean;
  debugOnlyCompute: boolean;
};

export const command = "agent";

export const describe =
  "connect to job queue and process raster tile rendering jobs";

export const builder = (yargs: Argv<{}>) => {
  const options = yargs
    .option("queue-url", {
      alias: "q",
      type: "string",
      nargs: 1,
      demandOption: true,
      requiresArg: true,
      description: "URL of the job queue",
      //defaultDescription: "current directory",
      default: "http://localhost:7081",
      group: "Agent options:",
    })
    .option("store", {
      alias: "s",
      type: "string",
      normalize: true,
      nargs: 1,
      demandOption: true,
      requiresArg: true,
      //demandOption: true,
      description: "ldproxy store directory",
      //defaultDescription: "current directory",
      default: "./",
      group: "Agent options:",
    })
    .option("ratio", {
      alias: "r",
      type: "number",
      nargs: 1,
      description: "image pixel ratio",
      default: 1,
      choices: [1, 2, 4, 8],
      group: "Agent options:",
    })
    .option("concurrency", {
      alias: "c",
      type: "number",
      nargs: 1,
      description:
        "number of worker processes, each rendering one job at a time (max: number of CPU cores - 1)",
      default: 1,
      choices: [1, 2, 4, 8, 16, 32],
      group: "Agent options:",
    })
    .option("debug-only-compute", {
      alias: "d",
      type: "boolean",
      default: false,
      hidden: true,
    });
  /*.example([
      ['$0 --config "~/config.json"', "Use custom config"],
      ["$0 --safe", "Start in safe mode"],
    ])*/

  if (process.env.XTRAPLATFORM_ENV !== "CONTAINER") {
    options.option("file-log", {
      alias: "f",
      type: "boolean",
      default: false,
      description: "log to file instead of stdout",
      group: "Agent options:",
    });
  }

  return options;
};

type Agent = {
  queueUrl: string;
  storePath: string;
  ratio: 1 | 2 | 4 | 8;
  debugOnlyCompute: boolean;
  verbosity: number;
  logger: Logger;
};

export const handler = async (argv: ArgumentsCamelCase<{}>) => {
  const argv2 = argv as ArgumentsCamelCase<AgentArgs>;
  const logger = await createLogger(argv2.verbose, argv2.fileLog, argv2.store);

  if (cluster.isPrimary) {
    const numWorkers = await countWorkers(argv2, logger);

    logger.info("Starting %d workers", numWorkers);

    for (let i = 0; i < numWorkers; i++) {
      const worker = cluster.fork();
      worker.on("error", (err) => {
        logger.error("Error from worker: %s)", err);
      });
    }

    let stopping = false;
    const stopWorkers = (signal: NodeJS.Signals) => {
      if (!stopping) {
        logger.info("Received %s, stopping workers", signal);
      }
      stopping = true;
      for (const worker of Object.values(cluster.workers ?? {})) {
        worker?.process.kill(signal);
      }
    };
    process.on("SIGINT", stopWorkers);
    process.on("SIGTERM", stopWorkers);

    cluster.on("exit", (worker, code, signal) => {
      logger.debug(
        "Worker with pid %s stopped (exit code: %d, signal: %s)",
        worker.process.pid,
        code,
        signal
      );
      if (stopping) {
        if (Object.keys(cluster.workers ?? {}).length === 0) {
          logger.info("All workers stopped");
          process.exit(0);
        }
      } else if (code !== 0) {
        logger.debug(
          "Worker with pid %s was stopped unexpectedly, starting a new one",
          worker.process.pid
        );
        cluster.fork();
      }
    });
  } else {
    const agent: Agent = {
      queueUrl: `${argv2.queueUrl}/api/jobs/rpc`,
      storePath: argv2.store,
      ratio: argv2.ratio,
      debugOnlyCompute: argv2.debugOnlyCompute,
      verbosity: argv2.verbose,
      logger,
    };

    processFromQueue(agent).catch((err) => {
      logger.error(err);
      process.exit(1);
    });

    logger.debug("Worker with pid %d started", process.pid);
  }
};

const countWorkers = async (argv: AgentArgs, logger: Logger) => {
  const tilesetFileProvider = await findTilesetFileRasterProvider(argv.store);

  // Concurrent jobs on one tileset file fail, see findTilesetFileRasterProvider.
  if (tilesetFileProvider) {
    logger.warn(
      "Raster tiles of %s are stored in one file per tileset, using a single worker",
      tilesetFileProvider
    );
    return 1;
  }

  return Math.max(1, Math.min(availableParallelism() - 1, argv.concurrency));
};

const JOB_TYPE = "tile-seeding:raster:png";

const XTRALINK_LIBRARY = new URL(
  `../../vendor/xtralink/lib/${process.platform === "darwin" ? "libxtralink.dylib" : "libxtralink.so"}`,
  import.meta.url
);

// Imported on demand, because loading the binding starts the Go runtime, which
// only the workers need. The binding reads the library path when it loads.
const loadJobQueue = async () => {
  process.env.GENFFI_LIBRARY_XTRALINK ??= fileURLToPath(XTRALINK_LIBRARY);

  return import("../../vendor/xtralink/ffi/node/api.ts");
};

async function processFromQueue(agent: Agent) {
  const { JobProcessor, JobQueue } = await loadJobQueue();

  const processor = JobProcessor.register({
    process: (partialJob) =>
      processJob(agent, partialJob, (delta) =>
        JobQueue.updatePartial(partialJob.id, delta)
      ),
  });

  JobQueue.start({
    concurrency: 1,
    executor: `xtratiler-${hostname()}-${process.pid}`,
    queue: GenModel.Enums.Queue.RPC,
    rpcUrl: agent.queueUrl,
    redis: [],
  });
  await JobQueue.register(JOB_TYPE, 1, processor);

  agent.logger.info("Processing %s jobs from %s", JOB_TYPE, agent.queueUrl);

  // stop() waits for the job being rendered, so it is reported before exiting.
  const stop = async () => {
    await JobQueue.stop();
    await processor.close();
    agent.logger.info("Disconnected from job queue: %s", agent.queueUrl);
    process.exit(0);
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

const processJob = async (
  agent: Agent,
  partialJob: PartialJob,
  addProgress: (delta: number) => void
): Promise<JobResult> => {
  agent.logger.trace("Received job from queue: %o", partialJob);

  const details = partialJob.context;
  const apiId = details.tileProvider.replace("-tiles", "");
  const tileset = details.tileSet.substring(0, details.tileSet.lastIndexOf("_"));
  const errors: string[] = [];

  const storage: StorageExplicit = {
    type: StorageType.EXPLICIT,
    store: agent.storePath,
    tileStorage: details.storage.type,
    jobSize: parseInt(details.storage.jobSize),
    vector: details.storage.vector,
    raster: details.storage.raster,
    style: details.storage.style,
  };

  const job: JobParameters = {
    id: partialJob.id,
    api: apiId,
    tileset: tileset,
    tmsId: details.tileMatrixSet,
    z: details.subMatrices[0].level,
    minX: details.subMatrices[0].colMin,
    maxX: details.subMatrices[0].colMax,
    minY: details.subMatrices[0].rowMin,
    maxY: details.subMatrices[0].rowMax,
    ratio: agent.ratio,
    overwrite: details.isReseed,
    mbtilesForceXyz: false,
    storage,
    agent: true,
    verbosity: agent.verbosity,
    debugOnlyCompute: agent.debugOnlyCompute,
    addError: (err) => errors.push(err),
    updateProgress: async (progress, last) => {
      const current = last ? progress.total : progress.current;
      const delta = current - progress.last;
      progress.last = current;

      try {
        addProgress(delta);
        agent.logger.debug("Updated job progress: %s", partialJob.id);
      } catch (err) {
        agent.logger.error("Failed to update job progress: %s (%s)", partialJob.id, err);
      }
    },
  };

  agent.logger.debug("Submitting rendering job: %o", job);

  try {
    await render(job, agent.logger.child({ name: job.id }));
  } catch (err) {
    agent.logger.error(`Error rendering job with id ${job.id}: ${err}`);
    errors.push(String(err));
  }

  return errors.length > 0
    ? { status: GenModel.Enums.Result.RETRY, messages: errors }
    : { status: GenModel.Enums.Result.SUCCESS, messages: [] };
};

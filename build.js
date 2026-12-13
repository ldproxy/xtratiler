import { build } from "esbuild";
import { clean } from "esbuild-plugin-clean";
import { replace } from "esbuild-plugin-replace";
import { copy } from "esbuild-plugin-copy";
import pkg from "./package.json" with { type: "json" };
import sharpPkg from "./node_modules/sharp/package.json" with { type: "json" };

const platform = `${process.platform}-${process.arch}`;
const koffiNative = `${process.platform}_${process.arch}/koffi.node`;
const nodeVersion = process.versions.node.split(".")[0];

if (nodeVersion !== "24") {
  console.error(
    `Node.js version ${nodeVersion} is not supported, please use Node.js version 24.`
  );
  process.exit(1);
}

const common = {
  bundle: true,
  platform: "node",
  target: "node24",
  format: "cjs",
  minify: true,
  banner: {
    js: "const require2 = require('node:sea').isSea() ? require('node:module').createRequire(__filename) : require; const importMetaUrl = require('node:url').pathToFileURL(__filename).href;",
  },
  define: {
    "process.env.NODE_ENV": '"production"',
    "import.meta.url": "importMetaUrl",
  },
};

// The xtralink binding runs its own worker threads from a file next to it, so
// the worker is a bundle of its own. Its native paths resolve from lib/xtralink.
await build({
  ...common,
  entryPoints: ["vendor/xtralink/ffi/node/worker.ts"],
  outfile: "build/lib/xtralink/worker.cjs",
  plugins: [
    replace({
      delimiters: ["", ""],
      values: {
        [`require('@koromix/koffi-${platform}')`]: `require2('../@koromix/koffi-${platform}/${koffiNative}')`,
      },
    }),
  ],
});

await build({
  ...common,
  entryPoints: ["src/index.ts"],
  //logLevel: "debug",
  /*loader: {
    ".node": "copy",
  },*/
  outdir: "build",
  outbase: "node_modules",
  entryNames: "bin/[name]",
  assetNames: "lib/[dir]/[name]",
  outExtension: {
    ".js": ".cjs",
  },
  plugins: [
    clean({
      patterns: ["./build/*", "!./build/lib", "!./build/lib/xtralink/**"],
    }),
    replace({
      delimiters: ["", ""],
      values: {
        "require('../../lib/node-v'":
          "require2('../lib/@maplibre/maplibre-gl-native/lib/node-v'",
        "require('./lib/node-v'":
          "require2('../lib/@maplibre/maplibre-gl-native/lib/node-v'",
        "process.versions.modules": `"${process.versions.modules}"`,
        "${runtimePlatform}": platform,
        "/mbgl": "/mbgl.node",
        [`require("@img/sharp-${platform}/sharp.node")`]: `require2('../lib/@img/sharp-${platform}/lib/sharp-${platform}-${sharpPkg.version}.node')`,
        "require('bindings')('node_sqlite3.node')":
          "require2('../lib/sqlite3/build/Release/node_sqlite3.node')",
        "./schema.sql": "../lib/@mapbox/mbtiles/lib/schema.sql",
        [`require('@koromix/koffi-${platform}')`]: `require2('../lib/@koromix/koffi-${platform}/${koffiNative}')`,
        '"./worker.js"': '"../lib/xtralink/worker.cjs"',
        "../../vendor/xtralink/lib/": "../lib/xtralink/",
        $$VERSION$$: pkg.version,
      },
    }),
    copy({
      assets: [
        {
          from: ["./node_modules/@maplibre/**/*.node"],
          to: ["./lib/@maplibre"],
        },
        {
          from: [
            "./node_modules/@img/**/*.node",
            "./node_modules/@img/**/*.dylib",
            "./node_modules/@img/**/*.so.*",
          ],
          to: ["./lib/@img"],
        },
        {
          from: ["./node_modules/sqlite3/**/*.node"],
          to: ["./lib/sqlite3"],
        },
        {
          from: ["./node_modules/@mapbox/**/*.sql"],
          to: ["./lib/@mapbox"],
        },
        {
          from: ["./node_modules/@koromix/**/*.node"],
          to: ["./lib/@koromix"],
        },
        {
          from: [
            "./vendor/xtralink/lib/*.dylib",
            "./vendor/xtralink/lib/*.so",
          ],
          to: ["./lib/xtralink"],
        },
      ],
    }),
  ],
});

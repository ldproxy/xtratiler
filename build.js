import { build } from "esbuild";
import { clean } from "esbuild-plugin-clean";
import { replace } from "esbuild-plugin-replace";
import { copy } from "esbuild-plugin-copy";
import pkg from "./package.json" with { type: "json" };
import sharpPkg from "./node_modules/sharp/package.json" with { type: "json" };

const platform = `${process.platform}-${process.arch}`;
const nodeVersion = process.versions.node.split(".")[0];

if (nodeVersion !== "24") {
  console.error(
    `Node.js version ${nodeVersion} is not supported, please use Node.js version 24.`
  );
  process.exit(1);
}

await build({
  entryPoints: ["src/index.ts"],
  bundle: true,
  platform: "node",
  target: "node24",
  format: "cjs",
  minify: true,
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
  banner: {
    //js: "import { createRequire } from 'module';const require = createRequire(import.meta.url);",
    js: "const require2 = require('node:sea').isSea() ? require('node:module').createRequire(__filename) : require; const importMetaUrl = require('node:url').pathToFileURL(__filename).href;",
  },
  define: {
    "process.env.NODE_ENV": '"production"',
    "import.meta.url": "importMetaUrl",
  },
  plugins: [
    clean({
      patterns: ["./build/*"],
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
      ],
    }),
  ],
});

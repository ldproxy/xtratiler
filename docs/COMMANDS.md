# Commands

## Usage

```sh
$ xtratiler --help
```

Help output:

```
xtratiler <command>

Commands:
  xtratiler agent           connect to job queue and process raster tile rendering jobs
  xtratiler render <style>  submit a raster tile rendering job

Options:
  -h, --help     Show help  [boolean]
      --version  Show version number  [boolean]
  -v, --verbose  Run with verbose logging  [count]
      --yes      Do not ask for confirmation  [boolean]
```

## Available commands

- [agent](#agent)
- [render](#render)

### agent

```sh
$ xtratiler agent --help
```

Help output:

```
xtratiler agent

connect to job queue and process raster tile rendering jobs

Agent options:
  -q, --queue-url      URL of the job queue: http(s)://host:port of ldproxy, or redis(s)://[user@]host:port[,host:port...][/db][?cluster=true] (more than one host means a Redis cluster)  [string] [required] [default: "http://localhost:7081"]
  -s, --store          ldproxy store directory  [string] [required] [default: "./"]
  -r, --ratio          image pixel ratio  [number] [choices: 1, 2, 4, 8] [default: 1]
  -c, --concurrency    number of worker processes, each rendering one job at a time (max: number of CPU cores - 1)  [number] [choices: 1, 2, 4, 8, 16, 32] [default: 1]
      --queue-cluster  cluster name of the job queue, must match the one ldproxy uses  [string]
  -f, --file-log       log to file instead of stdout  [boolean] [default: false]

Redis options:
      --redis-password-file  file with the Redis password (alternative: XTRATILER_REDIS_PASSWORD)  [string]
      --redis-tls-ca         PEM file to verify the Redis server certificate against, instead of the system roots  [string]
      --redis-tls-cert       PEM file with the client certificate for Redis  [string]
      --redis-tls-key        PEM file with the client key for Redis  [string]

Options:
  -h, --help     Show help  [boolean]
      --version  Show version number  [boolean]
  -v, --verbose  Run with verbose logging  [count]
      --yes      Do not ask for confirmation  [boolean]
```

### render

```sh
$ xtratiler render --help
```

Help output:

```
xtratiler render <style>

submit a raster tile rendering job (ONLY FOR TESTING OR DEBUGGING)

Positionals:
  style  mablibre style to render  [string] [required]

Render options:
  -s, --store              ldproxy store directory  [string] [required] [default: "./"]
  -t, --tms                tile matrix set  [string] [default: "WebMercatorQuad"]
  -z, --zoom               zoom level  [number] [default: 0]
  -x, --min-x              min col  [number] [default: 0]
  -X, --max-x              max col  [number] [default: minx]
  -y, --min-y              min row  [number] [default: 0]
  -Y, --max-y              max row  [number] [default: miny]
  -r, --ratio              image pixel ratio  [number] [choices: 1, 2, 4, 8] [default: 1]
  -o, --overwrite          overwrite existing tiles instead of skipping them  [boolean] [default: false]
      --mbtiles-force-xyz  when writing to mbtiles, use XYZ instead of TMS tiling scheme  [boolean] [default: false]

Options:
  -h, --help     Show help  [boolean]
      --version  Show version number  [boolean]
  -v, --verbose  Run with verbose logging  [count]
      --yes      Do not ask for confirmation  [boolean]
```

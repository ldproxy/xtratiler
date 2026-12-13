# xtratiler

Raster tile renderer for [ldproxy](https://github.com/interactive-instruments/ldproxy).

## Documentation

- [English](docs/en/README.md)
- [German](docs/de/README.md)

## CLI Command Reference

- [English](docs/COMMANDS.md)

## Development

The agent talks to the ldproxy job queue through the [xtralink](https://github.com/ldproxy/xtralink) binding, which is vendored into `vendor/xtralink` before building. This needs Go with cgo. Without an argument, the release pinned in `xtralink.sh` is downloaded:

```sh
npm run xtralink                                # pinned release
npm run xtralink -- ../../ws-xtrahub/xtralink   # local checkout, or set XTRALINK_DIR
npm run build
```

To build the Docker image from local xtralink sources: `docker build --build-context xtralink-source=<dir> .`

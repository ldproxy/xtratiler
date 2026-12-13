#!/bin/sh
# Vendors the xtralink job queue binding into vendor/xtralink: the generated
# TypeScript binding from ffi/node, its model types, and the shared library
# built from source for this platform. Needs Go with cgo, make, curl and tar.
#
#   ./xtralink.sh [xtralink checkout]
#
# Without a checkout (argument or XTRALINK_DIR), the pinned release is downloaded.
set -e

# renovate: datasource=github-tags depName=ldproxy/xtralink
XTRALINK_VERSION=0.9.15

cd "$(dirname "$0")"
VENDOR="$PWD/vendor/xtralink"
SOURCE="${1:-$XTRALINK_DIR}"

if [ -z "$SOURCE" ]; then
  SOURCE=$(mktemp -d)
  trap 'rm -rf "$SOURCE"' EXIT
  curl -fsSL "https://github.com/ldproxy/xtralink/archive/refs/tags/v$XTRALINK_VERSION.tar.gz" \
    | tar -xz -C "$SOURCE" --strip-components=1
  REVISION="v$XTRALINK_VERSION"
else
  SOURCE=$(cd "$SOURCE" && pwd)
  REVISION=$(git -C "$SOURCE" describe --tags --always --dirty 2>/dev/null || echo "local")
fi

if [ ! -f "$SOURCE/genffi.config.ts" ]; then
  echo "No xtralink sources found at $SOURCE" >&2
  exit 1
fi

rm -rf "$VENDOR"
mkdir -p "$VENDOR/ffi" "$VENDOR/lib"

cp -R "$SOURCE/ffi/node" "$VENDOR/ffi/node"

# The binding only needs the GenModel types from the generator config, not the
# generator itself, which is not a dependency of xtratiler.
sed 's/^import type { Config } from "genffi";$/type Config = unknown;/' \
  "$SOURCE/genffi.config.ts" > "$VENDOR/genffi.config.ts"

(cd "$SOURCE/ffi/clib/main" && CGO_ENABLED=1 make shared OUT="$VENDOR/lib")

echo "$REVISION" > "$VENDOR/REVISION"
echo "Vendored xtralink $REVISION from $SOURCE"

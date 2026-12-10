#!/bin/sh
# Installs what render tests need on Ubuntu 24.04: the runtime libraries of the
# production image (see Dockerfile) and Node.js. Used by CI, the Dockerfile builder and test/render.Dockerfile.
set -e

NODE_VERSION=24.24.0

apt-get update -qq
DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends \
  ca-certificates curl xz-utils xvfb \
  libcurl4t64 libgl1 libopengl0 libwebp7 libpng16-16t64 libjpeg-turbo8 libuv1t64 libicu74 \
  >/dev/null

ARCH=$(dpkg --print-architecture | sed 's/amd64/x64/')
curl -fsSL "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-linux-$ARCH.tar.xz" \
  | tar -xJ -C /usr/local --strip-components=1

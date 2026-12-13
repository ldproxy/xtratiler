# Empty unless overridden with `--build-context xtralink-source=<xtralink sources>`,
# then the pinned xtralink release is downloaded instead.
FROM scratch AS xtralink-source

# Bookworm, because its glibc is older than the runtime's, so the library loads there
FROM golang:1.26-bookworm AS xtralink

COPY xtralink.sh /src/
COPY --from=xtralink-source / /xtralink-source/
RUN if [ -f /xtralink-source/genffi.config.ts ]; then /src/xtralink.sh /xtralink-source; else /src/xtralink.sh; fi

# Build on the runtime OS so any native addon compiled from source links against its glibc
FROM ubuntu:24.04 AS builder

COPY test/install-render-deps.sh /tmp/
RUN /tmp/install-render-deps.sh

COPY . /src
COPY --from=xtralink /src/vendor /src/vendor

RUN cd /src && npm ci

RUN cd /src && npm run docker



FROM ubuntu:24.04

#TODO: Add nvidia support
#FROM nvidia/opengl:1.2-glvnd-runtime
#ENV NVIDIA_VISIBLE_DEVICES=all
#ENV NVIDIA_DRIVER_CAPABILITIES=graphics,compat32,utility,display

RUN apt-get update \
    && DEBIAN_FRONTEND="noninteractive" TZ="Europe/Berlin" apt-get install -y --no-install-recommends \
    tzdata \
    tini \
    ca-certificates \
    libcurl4t64 \
    libgl1 \
    libwebp7 \
    libpng16-16t64 \
    libjpeg-turbo8 \
    libopengl0 \
    libuv1t64 \
    libicu74 \
    xvfb \
    && rm -rf /var/lib/apt/lists/*

COPY --from=builder /src/dist/app /app 

WORKDIR /store

ENV XTRAPLATFORM_ENV=CONTAINER

# tini reaps the Xvfb started by the xt wrapper and forwards signals to xtratiler
ENTRYPOINT ["/usr/bin/tini", "--", "/app/bin/xt"]

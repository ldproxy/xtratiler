FROM node:24-trixie AS builder

COPY . /src

RUN cd /src && npm ci

RUN cd /src && npm run docker



FROM ubuntu:24.04

#TODO: Add nvidia support
#FROM nvidia/opengl:1.2-glvnd-runtime
#ENV NVIDIA_VISIBLE_DEVICES=all
#ENV NVIDIA_DRIVER_CAPABILITIES=graphics,compat32,utility,display

RUN apt-get update \
    && apt-get upgrade -y \
    && DEBIAN_FRONTEND="noninteractive" TZ="Europe/Berlin" apt-get install -y \
    tzdata \
    libcurl4t64 \
    libgl1 \
    libwebp7 \
    libpng16-16t64 \
    libjpeg-turbo8 \
    libopengl0 \
    libuv1t64 \
    libicu74 \
    xvfb

COPY --from=builder /src/dist/app /app 

WORKDIR /store

ENV XTRAPLATFORM_ENV=CONTAINER

ENTRYPOINT ["/app/bin/xt"]

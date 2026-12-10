#!/bin/sh
# Runs the render tests like CI does. Pass --update to rewrite the reference images.
set -e
cd "$(dirname "$0")/.."

docker build -q -t xtratiler-render-test -f test/render.Dockerfile test >/dev/null

UPDATE=false
[ "$1" = "--update" ] && UPDATE=true

docker run --rm \
  -v "$PWD":/src \
  -v xtratiler-render-node-modules:/src/node_modules \
  -e UPDATE_REFERENCES=$UPDATE \
  xtratiler-render-test \
  sh -c "npm ci --silent && xvfb-run -a npm run test:render"

FROM ubuntu:24.04
COPY install-render-deps.sh /tmp/
RUN /tmp/install-render-deps.sh
WORKDIR /src

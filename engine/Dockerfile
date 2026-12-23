FROM node:24.14.0-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 && rm -rf /var/lib/apt/lists/* && npm install -g --ignore-scripts --no-audit --no-fund typescript@5.9.3
COPY --chown=10001:10001 . /opt/eng/
USER 10001:10001
WORKDIR /tmp

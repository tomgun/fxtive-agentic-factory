FROM node:24.14.0-bookworm-slim
RUN npm install -g --ignore-scripts --no-audit --no-fund typescript@5.9.3
COPY lint.cjs /opt/lint.cjs
USER 10001:10001
WORKDIR /work

#!/bin/sh
set -eu
cat > subject.ts
cp /opt/eng/strict.json ./tsconfig.json
tsc -p tsconfig.json
node /opt/eng/lint.cjs subject.ts "$@"

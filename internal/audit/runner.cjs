'use strict'
const fs = require('node:fs')
const audit = require('./audit.cjs')
const report = audit(JSON.parse(fs.readFileSync(0, 'utf8')))
process.stdout.write(JSON.stringify(report, null, 2) + '\n')

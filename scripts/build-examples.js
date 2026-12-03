#!/usr/bin/env node
// Builds every example in ./examples as a mockup into ./out-examples/<name>/
const fs = require('fs');
const path = require('path');
const { build } = require('./build');

const ROOT = path.resolve(__dirname, '..');
const dir = path.join(ROOT, 'examples');
fs.rmSync(path.join(ROOT, 'out-examples'), { recursive: true, force: true });
for (const name of fs.readdirSync(dir).sort()) {
  const cfg = path.join(dir, name, 'site.config.json');
  if (fs.existsSync(cfg)) build({ config: cfg, out: path.join('out-examples', name), mockup: true });
}

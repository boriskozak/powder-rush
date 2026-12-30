// Some static hosts serve .glb as a download, so the model ships as text. Source of truth: assets-src/rider.glb
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
mkdirSync('public/models', { recursive: true });
for (const n of ['rider', 'cleo', 'lila', 'hillary', 'boris', 'george', 'ruby', 'mo']) writeFileSync(`public/models/${n}.json`, JSON.stringify([{ glb: readFileSync(`assets-src/${n}.glb`).toString('base64') }]));

// Some static hosts serve .glb as a download, so the model ships as text. Source of truth: assets-src/rider.glb
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
mkdirSync('public/models', { recursive: true });
writeFileSync('public/models/rider.json', JSON.stringify([{ glb: readFileSync('assets-src/rider.glb').toString('base64') }]));

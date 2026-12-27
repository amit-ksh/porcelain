// Collects the page, and only the parts of three.js it uses, into cloud/dist.
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto'; import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'); const dist = path.join(root, 'cloud/dist'); const three = path.join(root, 'node_modules/three');
rmSync(dist, { recursive: true, force: true }); cpSync(path.join(root, 'public'), dist, { recursive: true });
const seen = new Set(); const add = (rel) => { if (seen.has(rel)) return; seen.add(rel); const src = readFileSync(path.join(three, rel), 'utf8'); const to = path.join(dist, 'three', rel); mkdirSync(path.dirname(to), { recursive: true }); writeFileSync(to, src); for (const [, f] of src.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) add(path.posix.join(path.posix.dirname(rel), f)); };
add('build/three.module.js'); add('examples/jsm/environments/RoomEnvironment.js'); cpSync(path.join(three, 'LICENSE'), path.join(dist, 'three/LICENSE'));
const map = readFileSync(path.join(dist, 'index.html'), 'utf8').match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]; const hash = createHash('sha256').update(map).digest('base64');
writeFileSync(path.join(dist, '_headers'), `/*
  Content-Security-Policy: default-src 'self'; script-src 'self' 'sha256-${hash}'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'
  Permissions-Policy: camera=(), microphone=()
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
`); console.log('cloud/dist ready,', seen.size, 'three.js files');

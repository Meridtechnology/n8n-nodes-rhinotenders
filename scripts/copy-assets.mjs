import fs from 'node:fs';
import path from 'node:path';

const src = path.resolve('nodes/RhinoTenders/rhinotenders.svg');
const destDir = path.resolve('dist/nodes/RhinoTenders');
fs.mkdirSync(destDir, { recursive: true });
fs.copyFileSync(src, path.join(destDir, 'rhinotenders.svg'));
console.log('Copied rhinotenders.svg to dist/nodes/RhinoTenders/');

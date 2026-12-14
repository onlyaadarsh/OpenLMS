import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, '..');
const require = createRequire(path.join(webRoot, 'package.json'));

const sourceCss = require.resolve('@videojs/react/video/skin.css');
const targetDir = path.join(webRoot, 'public', 'vendor');
const targetCss = path.join(targetDir, 'videojs-skin.css');

fs.mkdirSync(targetDir, { recursive: true });
fs.copyFileSync(sourceCss, targetCss);

// Sandbox entrypoint: copy PREDICTED.json to /output, byte-identical.
// Node stdlib only.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';

const src = existsSync('/bot/PREDICTED.json') ? '/bot/PREDICTED.json' : 'PREDICTED.json';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
mkdirSync(outDir, { recursive: true });
copyFileSync(src, `${outDir}/PREDICTED.json`);

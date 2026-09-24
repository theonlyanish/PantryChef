// Records this project's folder for the packaged desktop app (read by main.js),
// so the installed .exe runs the project's server against data\pantry.sqlite.
import { writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
writeFileSync(join(projectRoot, 'app-config.json'), JSON.stringify({ projectRoot }, null, 2) + '\n');
console.log(`app-config.json -> ${projectRoot}`);

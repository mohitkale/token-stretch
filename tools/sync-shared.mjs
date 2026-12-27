// trim-core.mjs has one source and one copy, so that each skill folder works on
// its own. Run this after changing the source. A test fails if they differ.
import fs from 'node:fs';
export const SOURCE = new URL('../skills/work-within-usage-limits/scripts/trim-core.mjs', import.meta.url);
export const COPY = new URL('../skills/find-token-waste/scripts/trim-core.mjs', import.meta.url);
if (process.argv[1]?.endsWith('sync-shared.mjs')) fs.copyFileSync(SOURCE, COPY);

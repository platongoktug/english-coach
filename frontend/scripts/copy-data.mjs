// Copies the open datasets downloaded by scripts/fetch_data.py (repo root) into public/data,
// so the web app can load them on demand. Missing files are fine: those features stay off.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "..", "..", "data");
const dest = join(here, "..", "public", "data");
mkdirSync(dest, { recursive: true });
for (const f of ["cmudict.dict", "cefrj-vocabulary-profile-1.5.csv"]) {
  if (existsSync(join(src, f))) copyFileSync(join(src, f), join(dest, f));
  else console.warn(`[copy-data] ${f} not found; run: python scripts/fetch_data.py`);
}

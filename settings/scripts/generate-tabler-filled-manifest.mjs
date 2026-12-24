/**
 * Writes apps/shared/generated/tabler-filled-names.json from dist/vendor Tabler filled SVGs.
 * Run before build:embed (and when vendor icons change).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..", "..", "..");
const filledDir = path.join(repoRoot, "dist", "vendor", "tabler-icons", "icons", "filled");
const outDir = path.join(repoRoot, "apps", "shared", "generated");
const outFile = path.join(outDir, "tabler-filled-names.json");

if (!fs.existsSync(filledDir)) {
  console.warn(`[tabler-manifest] skip: missing ${filledDir}`);
  process.exit(0);
}

const names = fs
  .readdirSync(filledDir)
  .filter((f) => f.endsWith(".svg"))
  .map((f) => f.slice(0, -4))
  .sort((a, b) => a.localeCompare(b));

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(names, null, 0));
console.log(`[tabler-manifest] wrote ${names.length} names → ${path.relative(repoRoot, outFile)}`);

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const LIMIT = 600;
const FORBIDDEN = [
  /from\s+["']playwright["']/,
  /from\s+["']puppeteer["']/,
  /from\s+["']openai["']/,
  /require\(\s*["']playwright["']\)/,
  /require\(\s*["']puppeteer["']\)/,
  /\bany\b/,
];

function walk(dir, files = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (entry.isFile() && entry.name.endsWith(".ts")) files.push(full);
  }
  return files;
}

const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
if (pkg.dependencies && Object.keys(pkg.dependencies).length > 0) {
  console.error("lint: package.json must not declare runtime dependencies.");
  process.exit(1);
}

const srcDir = path.join(root, "src");
const sourceFiles = statSync(srcDir, { throwIfNoEntry: false }) ? walk(srcDir) : [];
let total = 0;
for (const file of sourceFiles) {
  const text = readFileSync(file, "utf8");
  const lines = text.split("\n");
  total += lines[lines.length - 1] === "" ? lines.length - 1 : lines.length;
  for (const pattern of FORBIDDEN) {
    if (pattern.test(text)) {
      console.error(`lint: forbidden pattern ${pattern} in ${path.relative(root, file)}`);
      process.exit(1);
    }
  }
}

if (total > LIMIT) {
  console.error(`lint: src/ has ${total} lines; must be <= ${LIMIT}.`);
  process.exit(1);
}

console.log(`lint: ok (${total} src lines, limit <= ${LIMIT})`);

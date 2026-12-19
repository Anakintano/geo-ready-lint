import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { auditDir } from "../dist-test/src/index.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixtures = ["passing-site", "failing-site"];

for (const name of fixtures) {
  const dir = path.join(root, "examples", name);
  const indexPath = path.join(dir, "index.html");
  if (!existsSync(indexPath)) {
    console.error(`examples: missing ${path.relative(root, indexPath)}`);
    process.exit(1);
  }
  const result = await auditDir(dir);
  if (result.mode !== "dir" || typeof result.passed !== "boolean") {
    console.error(`examples: unexpected stub result for ${name}`);
    process.exit(1);
  }
}

console.log("examples: offline fixtures ok");

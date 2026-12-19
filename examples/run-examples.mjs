import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const cli = path.join(root, "dist-test", "src", "cli.js");

function runFixture(name) {
  const dir = path.join(root, "examples", name);
  return spawnSync(process.execPath, [cli, dir, "--json"], { encoding: "utf8" });
}

const passing = runFixture("passing-site");
if (passing.status !== 0) {
  console.error("examples: passing-site expected exit 0");
  console.error(passing.stdout || passing.stderr);
  process.exit(1);
}

const failing = runFixture("failing-site");
if (failing.status !== 1) {
  console.error("examples: failing-site expected exit 1");
  console.error(failing.stdout || failing.stderr);
  process.exit(1);
}

const report = JSON.parse(failing.stdout);
const ids = new Set(report.findings.map((item) => item.id));
for (const id of ["BOT_SEARCH_BLOCKED", "HEADER_NOINDEX", "EMPTY_JS_SHELL", "JSONLD_INVALID"]) {
  if (!ids.has(id)) {
    console.error(`examples: failing-site missing finding ${id}`);
    process.exit(1);
  }
}

console.log("examples: offline fixtures ok");

import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { auditDir, auditUrl } from "../src/index.js";
import { runCli } from "../src/cli.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

test("library stubs return the SPEC result shape", async () => {
  const dirResult = await auditDir(path.join(root, "examples", "passing-site"));
  assert.equal(dirResult.mode, "dir");
  assert.equal(dirResult.passed, true);
  assert.deepEqual(dirResult.summary, { errors: 0, warnings: 0, info: 0 });
  assert.deepEqual(dirResult.findings, []);

  const urlResult = await auditUrl("https://example.com");
  assert.equal(urlResult.mode, "url");
  assert.equal(urlResult.target, "https://example.com");
});

test("CLI --help exits 0 and missing target exits 2", async () => {
  assert.equal(await runCli(["--help"]), 0);
  assert.equal(await runCli([]), 2);
});

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { auditDir, auditUrl } from "../src/index.js";
import { runCli } from "../src/cli.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const passing = path.join(root, "examples", "passing-site");
const failing = path.join(root, "examples", "failing-site");

test("auditDir passes the clean fixture and fails the broken fixture", async () => {
  const pass = await auditDir(passing);
  assert.equal(pass.passed, true);
  assert.equal(pass.summary.errors, 0);
  assert.equal(pass.findings.some((item) => item.id === "LLMS_TXT_STATUS"), true);
  assert.equal(pass.findings.some((item) => item.id === "SITEMAP_STATUS"), true);

  const fail = await auditDir(failing);
  assert.equal(fail.passed, false);
  for (const id of ["BOT_SEARCH_BLOCKED", "HEADER_NOINDEX", "EMPTY_JS_SHELL", "JSONLD_INVALID"]) {
    assert.equal(fail.findings.some((item) => item.id === id), true, id);
  }
});

test("CLI exit codes are 0, 1, and 2", async () => {
  assert.equal(await runCli([passing]), 0);
  assert.equal(await runCli([failing, "--json"]), 1);
  assert.equal(await runCli([]), 2);
  assert.equal(await runCli([path.join(root, "examples", "missing-site")]), 2);
});

test("--fail-on-warn changes only the exit status of a warning report", async (t) => {
  const site = await mkdtemp(path.join(tmpdir(), "geo-ready-lint-"));
  t.after(() => rm(site, { recursive: true, force: true }));
  await writeFile(path.join(site, "index.html"), "<h1>Warnings-only fixture</h1>");

  const cli = fileURLToPath(new URL("../src/cli.js", import.meta.url));
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
  const normal = run(site, "--json");
  const strict = run(site, "--json", "--fail-on-warn");
  assert.equal(normal.status, 0, normal.stderr);
  assert.equal(strict.status, 1, strict.stderr);
  assert.equal(strict.stdout, normal.stdout);
  const report = JSON.parse(strict.stdout);
  assert.equal(report.summary.errors, 0);
  assert.ok(report.summary.warnings > 0);

  const info = run(passing, "--json", "--fail-on-warn");
  assert.equal(info.status, 0, info.stderr);
  assert.equal(JSON.parse(info.stdout).summary.warnings, 0);
  assert.ok(JSON.parse(info.stdout).summary.info > 0);
  assert.equal(run(failing, "--json", "--fail-on-warn").status, 1);
  assert.equal(run(path.join(site, "missing"), "--fail-on-warn").status, 2);
  assert.equal(run(site, "--fail-on-warn", "--unknown").status, 2);
});

test("auditUrl reads page HTML, robots.txt, llms.txt, and X-Robots-Tag", async () => {
  const server = createServer((req, res) => {
    if (req.url === "/robots.txt") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("User-agent: *\nAllow: /\nSitemap: https://example.com/sitemap.xml\n");
      return;
    }
    if (req.url === "/llms.txt") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("# Local Fixture\n\n> Offline URL-mode page.\n");
      return;
    }
    res.writeHead(200, { "content-type": "text/html", "x-robots-tag": "noindex" });
    res.end(`<!DOCTYPE html><html><head>
      <meta name="description" content="Fixture">
      <link rel="canonical" href="http://127.0.0.1/">
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage","url":"http://127.0.0.1/"}</script>
    </head><body><h1>Fixture</h1><p>${"readable ".repeat(60)}</p></body></html>`);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  try {
    const result = await auditUrl(`http://127.0.0.1:${address.port}/`, { timeout: 2000 });
    assert.equal(result.mode, "url");
    assert.equal(result.findings.some((item) => item.id === "HEADER_NOINDEX"), true);
    assert.equal(result.findings.some((item) => item.id === "ROBOTS_UNREACHABLE"), false);
    assert.equal(result.passed, false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});

test("auditUrl warns when robots.txt is unreachable", async () => {
  const server = createServer((req, res) => {
    if (req.url === "/robots.txt" || req.url === "/llms.txt") {
      res.writeHead(404);
      res.end("missing");
      return;
    }
    res.writeHead(200, { "content-type": "text/html" });
    res.end(`<!DOCTYPE html><html><head>
      <meta name="description" content="Fixture">
      <link rel="canonical" href="http://127.0.0.1/">
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage","url":"http://127.0.0.1/"}</script>
    </head><body><h1>Fixture</h1><p>${"readable ".repeat(60)}</p></body></html>`);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  try {
    const result = await auditUrl(`http://127.0.0.1:${address.port}/`, { timeout: 2000 });
    assert.equal(result.findings.some((item) => item.id === "ROBOTS_UNREACHABLE"), true);
    assert.equal(result.passed, true);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});

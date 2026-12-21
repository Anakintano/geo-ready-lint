import assert from "node:assert/strict";
import { test } from "node:test";
import { inspectRobots, isAllowed, parseRobots } from "../src/robots.js";

test("specific user-agent group wins over wildcard fallback", () => {
  const parsed = parseRobots(`
User-agent: *
Disallow: /

User-agent: OAI-SearchBot
Allow: /
`);
  assert.equal(isAllowed(parsed, "OAI-SearchBot", "/"), true);
  assert.equal(isAllowed(parsed, "PerplexityBot", "/"), false);
});

test("wildcard group applies when no specific agent matches", () => {
  const parsed = parseRobots(`
User-agent: *
Disallow: /private
`);
  assert.equal(isAllowed(parsed, "ChatGPT-User", "/private/notes"), false);
  assert.equal(isAllowed(parsed, "ChatGPT-User", "/public"), true);
});

test("longer allow rule overrides a shorter disallow", () => {
  const parsed = parseRobots(`
User-agent: *
Disallow: /
Allow: /docs
`);
  assert.equal(isAllowed(parsed, "OAI-SearchBot", "/docs/intro"), true);
  assert.equal(isAllowed(parsed, "OAI-SearchBot", "/blog"), false);
});

test("inspectRobots reports search blocks, training blocks, and sitemap status", () => {
  const findings = inspectRobots(
    `
User-agent: OAI-SearchBot
Disallow: /

User-agent: GPTBot
Disallow: /

Sitemap: https://example.com/sitemap.xml
`,
    "/",
  );
  assert.equal(findings.some((item) => item.id === "BOT_SEARCH_BLOCKED" && item.message.includes("OAI-SearchBot")), true);
  assert.equal(findings.some((item) => item.id === "BOT_TRAINING_BLOCKED" && item.message.includes("GPTBot")), true);
  assert.equal(findings.some((item) => item.id === "SITEMAP_STATUS" && item.message.includes("sitemap.xml")), true);
  assert.equal(findings.find((item) => item.id === "BOT_SEARCH_BLOCKED")?.severity, "error");
  assert.equal(findings.find((item) => item.id === "BOT_TRAINING_BLOCKED")?.severity, "info");
});

test("added crawler rules distinguish search errors from training info", () => {
  const robots = `
User-agent: dUcKaSsIsTbOt
User-agent: Meta-ExternalAgent
User-agent: Amazonbot
User-agent: Bytespider
Disallow: /private
`;
  assert.deepEqual(
    inspectRobots(robots, "/private/notes").map(({ id, severity, message }) => [id, severity, message]),
    [
      ["BOT_SEARCH_BLOCKED", "error", "robots.txt blocks DuckAssistBot on /private/notes"],
      ["BOT_TRAINING_BLOCKED", "info", "robots.txt blocks training crawler Meta-ExternalAgent on /private/notes"],
      ["BOT_TRAINING_BLOCKED", "info", "robots.txt blocks training crawler Amazonbot on /private/notes"],
      ["BOT_TRAINING_BLOCKED", "info", "robots.txt blocks training crawler Bytespider on /private/notes"],
      ["SITEMAP_STATUS", "info", "robots.txt does not declare a Sitemap URL."],
    ],
  );
  assert.deepEqual(inspectRobots(robots, "/public").map(({ id }) => id), ["SITEMAP_STATUS"]);
});

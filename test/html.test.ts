import assert from "node:assert/strict";
import { test } from "node:test";
import { inspectHtml } from "../src/html.js";

const ids = (html: string, live = false, robotsHeader?: string) =>
  inspectHtml(html, robotsHeader ? { live, robotsHeader } : { live }).map((item) => item.id);

test("detects JS shell, missing h1, and invalid JSON-LD", () => {
  const html = `<!DOCTYPE html><html><head>
    <meta name="robots" content="noindex">
    <script type="application/ld+json">{ "@type": "WebSite", name: "broken" }</script>
  </head><body><div id="root"></div><noscript>You need JavaScript to run this app.</noscript></body></html>`;
  const found = ids(html);
  assert.equal(found.includes("EMPTY_JS_SHELL"), true);
  assert.equal(found.includes("MISSING_H1"), true);
  assert.equal(found.includes("MISSING_META_DESC"), true);
  assert.equal(found.includes("JSONLD_INVALID"), true);
  assert.equal(found.includes("HEADER_NOINDEX"), true);
  assert.equal(found.includes("JSONLD_MISSING"), false);
});

test("HEADER_NOINDEX also reads X-Robots-Tag", () => {
  const html = `<html><head><title>Ok</title><meta name="description" content="Summary"><link rel="canonical" href="https://example.com/"></head>
    <body><h1>Hello world from a server rendered page with enough words to avoid a shell warning here.</h1></body></html>`;
  assert.equal(ids(html, true, "noindex").includes("HEADER_NOINDEX"), true);
});

test("valid JSON-LD without identity fields is ENTITY_SIGNALS_WEAK", () => {
  const html = `<html><head>
    <meta name="description" content="Summary text">
    <link rel="canonical" href="/local">
    <script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage","name":"Local"}</script>
  </head><body><h1>Local page</h1><p>${"word ".repeat(60)}</p></body></html>`;
  const found = inspectHtml(html, { live: false });
  assert.equal(found.some((item) => item.id === "ENTITY_SIGNALS_WEAK"), true);
  assert.equal(found.some((item) => item.id === "CANONICAL_MISSING"), false);
});

test("accepts JSON-LD @graph arrays and top-level arrays", () => {
  const graphHtml = `<html><head>
    <meta name="description" content="Summary text">
    <link rel="canonical" href="/local">
    <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization","name":"Northwind","url":"https://example.com/"}]}</script>
  </head><body><h1>Graph page</h1><p>${"word ".repeat(60)}</p></body></html>`;
  const graphIds = ids(graphHtml);
  assert.equal(graphIds.includes("JSONLD_INVALID"), false);
  assert.equal(graphIds.includes("ENTITY_SIGNALS_WEAK"), false);

  const arrayHtml = `<html><head>
    <meta name="description" content="Summary text">
    <link rel="canonical" href="/local">
    <script type="application/ld+json">[{"@context":"https://schema.org","@type":"WebSite","url":"https://example.com/"},{"@type":"Organization","sameAs":["https://example.com/about"]}]</script>
  </head><body><h1>Array page</h1><p>${"word ".repeat(60)}</p></body></html>`;
  const arrayIds = ids(arrayHtml);
  assert.equal(arrayIds.includes("JSONLD_INVALID"), false);
  assert.equal(arrayIds.includes("ENTITY_SIGNALS_WEAK"), false);

  const weakGraph = `<html><head>
    <meta name="description" content="Summary text">
    <link rel="canonical" href="/local">
    <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage","name":"Local"}]}</script>
  </head><body><h1>Weak graph</h1><p>${"word ".repeat(60)}</p></body></html>`;
  assert.equal(ids(weakGraph).includes("JSONLD_INVALID"), false);
  assert.equal(ids(weakGraph).includes("ENTITY_SIGNALS_WEAK"), true);
});

test("live mode flags a relative canonical href", () => {
  const html = `<html><head>
    <meta name="description" content="Summary text">
    <link rel="canonical" href="/local">
    <script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage","url":"https://example.com/"}</script>
  </head><body><h1>Live page</h1><p>${"word ".repeat(60)}</p></body></html>`;
  assert.equal(ids(html, true).includes("CANONICAL_MISSING"), true);
});

test("Article-like JSON-LD requires its own author and freshness fields", () => {
  const context = "https://schema.org";
  const date = "2026-12-01";
  const complete = {
    "@type": "Article", author: { "@type": "Person", name: "Example Author" },
    datePublished: date, dateModified: date,
  };
  const signals = (data: unknown) =>
    inspectHtml(`<script type="application/ld+json">${JSON.stringify(data)}</script>`, { live: false })
      .filter((finding) => finding.id === "ENTITY_SIGNALS_WEAK");

  for (const field of ["author", "datePublished", "dateModified"]) {
    const result = signals({ "@context": context, ...complete, [field]: null });
    assert.equal(result.length, 1, field);
    assert.equal(result[0]?.severity, "info");
  }

  assert.deepEqual(signals({ "@context": context, "@graph": [complete] }), []);
  const blog = { ...complete, "@type": ["WebPage", "BlogPosting"], author: [] };
  assert.equal(signals([{ "@context": context, ...complete }, blog]).length, 1);
  const news = { ...complete, "@type": "NewsArticle", dateModified: "" };
  assert.equal(signals({ "@context": context, "@graph": [complete, news] }).length, 1);
  assert.deepEqual(signals({ "@context": context, "@type": "WebPage", url: "https://example.com/" }), []);
});

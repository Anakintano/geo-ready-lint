import type { Finding } from "./audit.js";

export interface HtmlInspectOptions {
  live: boolean;
  robotsHeader?: string;
}

function finding(id: string, severity: Finding["severity"], message: string, hint: string): Finding {
  return { id, severity, message, hint };
}

function attrs(source: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  for (let match = re.exec(source); match; match = re.exec(source)) {
    out[(match[1] ?? "").toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? "";
  }
  return out;
}

function tags(html: string, name: string): Array<{ attrs: Record<string, string>; inner: string }> {
  const re = new RegExp(`<${name}\\b([^>]*)>([\\s\\S]*?)<\\/${name}>|<${name}\\b([^>]*)\\/?>`, "gi");
  const found: Array<{ attrs: Record<string, string>; inner: string }> = [];
  for (let match = re.exec(html); match; match = re.exec(html)) {
    found.push({ attrs: attrs(match[1] ?? match[3] ?? ""), inner: match[2] ?? "" });
  }
  return found;
}

function textOf(html: string): string {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function hasNoindex(value: string): boolean {
  return /(?:^|[\s,;:])(noindex|none)(?:$|[\s,;])/i.test(value);
}

function walkJson(value: unknown, keys: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) walkJson(item, keys);
    return;
  }
  if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      keys.add(key);
      walkJson(child, keys);
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

const ARTICLE_TYPES = new Set(["Article", "NewsArticle", "BlogPosting"]);
const ARTICLE_FIELDS = ["author", "datePublished", "dateModified"];

function hasArticleField(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasArticleField);
  if (typeof value === "string") return value.trim().length > 0;
  return isRecord(value) && Object.keys(value).length > 0;
}

function articleSignalsWeak(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(articleSignalsWeak);
  if (!isRecord(value)) return false;
  const type = value["@type"];
  const types = Array.isArray(type) ? type : [type];
  return (types.some((entry) => typeof entry === "string" && ARTICLE_TYPES.has(entry))
    && ARTICLE_FIELDS.some((field) => !hasArticleField(value[field])))
    || articleSignalsWeak(value["@graph"]);
}

function hasLdType(value: Record<string, unknown>): boolean {
  if ("@type" in value) return true;
  const graph = value["@graph"];
  return Array.isArray(graph) && graph.some((node) => isRecord(node) && hasLdType(node));
}

function ldValid(value: unknown, inheritedContext = false): boolean {
  if (Array.isArray(value)) {
    if (value.length === 0) return false;
    const context = inheritedContext || value.some((item) => isRecord(item) && "@context" in item);
    return context && value.every((item) => ldValid(item, context));
  }
  if (!isRecord(value)) return false;
  const context = inheritedContext || "@context" in value;
  if (!context || !hasLdType(value)) return false;
  const graph = value["@graph"];
  return !Array.isArray(graph) || graph.every((node) => ldValid(node, context));
}

export function inspectHtml(html: string, options: HtmlInspectOptions): Finding[] {
  const findings: Finding[] = [];
  const metas = tags(html, "meta");
  const robotsMeta = metas.find((tag) => (tag.attrs.name ?? "").toLowerCase() === "robots");
  if (hasNoindex(options.robotsHeader ?? "") || hasNoindex(robotsMeta?.attrs.content ?? "")) {
    findings.push(finding("HEADER_NOINDEX", "error", "The page asks crawlers not to index it via X-Robots-Tag or meta robots.", "Remove noindex or none from the robots header and meta tag if this page should be cited."));
  }

  const words = textOf(html).split(" ").filter(Boolean);
  const spa = /\bid\s*=\s*["']?(root|app|__next|__nuxt)["']?/i.test(html);
  const noscriptJs = tags(html, "noscript").some((tag) => /javascript|enable js/i.test(textOf(tag.inner)));
  if (words.length < 50 && (spa || noscriptJs)) {
    findings.push(finding("EMPTY_JS_SHELL", "error", "Raw HTML looks like a JavaScript shell with almost no visible text.", "Server-render the main heading and body copy so citation crawlers can read the page without executing JavaScript."));
  }

  if (!tags(html, "h1").some((tag) => textOf(tag.inner).length > 0)) {
    findings.push(finding("MISSING_H1", "warn", "No <h1> with visible text was found in the raw HTML.", "Add one clear <h1> that names the page topic in the initial HTML."));
  }

  const description = metas.find((tag) => (tag.attrs.name ?? "").toLowerCase() === "description");
  if (!description || !(description.attrs.content ?? "").trim()) {
    findings.push(finding("MISSING_META_DESC", "warn", "Missing or empty meta description.", "Add a concise meta name=\"description\" that summarizes the page for search and citation snippets."));
  }

  const scripts = tags(html, "script").filter((tag) => (tag.attrs.type ?? "").toLowerCase().includes("application/ld+json"));
  const parsedBlocks: unknown[] = [];
  let invalid = false;
  for (const script of scripts) {
    try {
      const parsed: unknown = JSON.parse(script.inner);
      parsedBlocks.push(parsed);
      if (!ldValid(parsed)) invalid = true;
    } catch {
      invalid = true;
    }
  }
  if (scripts.length === 0) {
    findings.push(finding("JSONLD_MISSING", "warn", "No JSON-LD structured data block was found.", "Add an application/ld+json script with @context and @type so crawlers can identify the entity."));
  } else if (invalid) {
    findings.push(finding("JSONLD_INVALID", "error", "A JSON-LD block is invalid JSON or omits @context / @type.", "Fix the JSON-LD so every block parses and includes both @context and @type."));
  }

  const canonical = tags(html, "link").find((tag) => (tag.attrs.rel ?? "").toLowerCase().split(/\s+/).includes("canonical"));
  const href = canonical?.attrs.href?.trim() ?? "";
  if (!canonical || !href || (options.live && !/^https?:\/\//i.test(href))) {
    findings.push(finding("CANONICAL_MISSING", "warn", options.live ? "Canonical link is missing or does not use an absolute http(s) URL." : "Canonical link is missing from the raw HTML.", "Add <link rel=\"canonical\"> with the preferred absolute URL for this page."));
  }

  if (parsedBlocks.length > 0 && !invalid) {
    const keys = new Set<string>();
    for (const block of parsedBlocks) walkJson(block, keys);
    if (parsedBlocks.some(articleSignalsWeak)) {
      findings.push(finding("ENTITY_SIGNALS_WEAK", "info", "Article JSON-LD is missing author, datePublished, or dateModified.", "Add the author, publication date, and last modified date to each Article, NewsArticle, or BlogPosting."));
    } else if (!["sameAs", "url", "datePublished", "dateModified"].some((key) => keys.has(key))) {
      findings.push(finding("ENTITY_SIGNALS_WEAK", "info", "JSON-LD is missing identity or freshness fields such as sameAs, url, datePublished, or dateModified.", "Add at least one of sameAs, url, datePublished, or dateModified to the JSON-LD entity."));
    }
  }
  return findings;
}

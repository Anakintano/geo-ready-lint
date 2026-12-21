import type { Finding } from "./audit.js";

const SEARCH_BOTS = ["OAI-SearchBot", "PerplexityBot", "Claude-SearchBot", "ChatGPT-User", "DuckAssistBot"];
const TRAINING_BOTS = [
  "GPTBot", "ClaudeBot", "Google-Extended", "CCBot", "Meta-ExternalAgent", "Amazonbot", "Bytespider",
];

interface Rule {
  allow: boolean;
  pattern: string;
}

interface Group {
  agents: string[];
  rules: Rule[];
}

export interface ParsedRobots {
  groups: Group[];
  sitemaps: string[];
}

export function parseRobots(text: string): ParsedRobots {
  const groups: Group[] = [];
  const sitemaps: string[] = [];
  let current: Group | null = null;
  let sawRule = false;

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (key === "sitemap") {
      if (value) sitemaps.push(value);
      continue;
    }
    if (key === "user-agent") {
      if (!current || sawRule) {
        current = { agents: [], rules: [] };
        groups.push(current);
        sawRule = false;
      }
      if (value) current.agents.push(value);
      continue;
    }
    if ((key === "allow" || key === "disallow") && current) {
      current.rules.push({ allow: key === "allow", pattern: value });
      sawRule = true;
    }
  }
  return { groups, sitemaps };
}

function groupsFor(groups: Group[], agent: string): Group[] {
  const needle = agent.toLowerCase();
  const specific = groups.filter((group) => group.agents.some((name) => name.toLowerCase() === needle));
  return specific.length > 0 ? specific : groups.filter((group) => group.agents.includes("*"));
}

function patternMatches(pattern: string, path: string): boolean {
  if (!pattern) return false;
  let source = "^";
  for (let i = 0; i < pattern.length; i += 1) {
    const char = pattern[i] ?? "";
    if (char === "*") source += ".*";
    else if (char === "$" && i === pattern.length - 1) source += "$";
    else source += char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(source).test(path);
}

export function isAllowed(parsed: ParsedRobots, agent: string, path: string): boolean {
  const rules = groupsFor(parsed.groups, agent).flatMap((group) => group.rules);
  let winner: Rule | undefined;
  for (const rule of rules) {
    if (!patternMatches(rule.pattern, path)) continue;
    if (
      !winner ||
      rule.pattern.length > winner.pattern.length ||
      (rule.pattern.length === winner.pattern.length && rule.allow && !winner.allow)
    ) {
      winner = rule;
    }
  }
  return winner ? winner.allow : true;
}

function finding(id: string, severity: Finding["severity"], message: string, hint: string): Finding {
  return { id, severity, message, hint };
}

export function inspectRobots(robotsTxt: string | null, targetPath: string): Finding[] {
  const findings: Finding[] = [];
  const parsed = robotsTxt === null ? { groups: [], sitemaps: [] } : parseRobots(robotsTxt);

  if (robotsTxt !== null) {
    for (const bot of SEARCH_BOTS) {
      if (!isAllowed(parsed, bot, targetPath)) {
        findings.push(finding("BOT_SEARCH_BLOCKED", "error", `robots.txt blocks ${bot} on ${targetPath}`, `Allow ${bot} in robots.txt if you want that AI search crawler to cite this page.`));
      }
    }
    for (const bot of TRAINING_BOTS) {
      if (!isAllowed(parsed, bot, targetPath)) {
        findings.push(finding("BOT_TRAINING_BLOCKED", "info", `robots.txt blocks training crawler ${bot} on ${targetPath}`, "This training block does not affect AI search citations; leave it if you only want to opt out of model training."));
      }
    }
  }

  findings.push(
    parsed.sitemaps.length > 0
      ? finding("SITEMAP_STATUS", "info", `robots.txt declares Sitemap: ${parsed.sitemaps[0]}`, "Keep the Sitemap URL absolute and reachable so crawlers can discover canonical pages.")
      : finding("SITEMAP_STATUS", "info", "robots.txt does not declare a Sitemap URL.", "Add a Sitemap: line to robots.txt if you want crawlers to find a canonical URL list."),
  );
  return findings;
}

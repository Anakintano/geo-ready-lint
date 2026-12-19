import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { inspectHtml } from "./html.js";
import { inspectRobots } from "./robots.js";

export type Severity = "error" | "warn" | "info";
export type AuditMode = "url" | "dir";

export interface AuditOptions {
  timeout?: number;
}

export interface Finding {
  id: string;
  severity: Severity;
  message: string;
  hint: string;
}

export interface AuditResult {
  target: string;
  mode: AuditMode;
  passed: boolean;
  summary: { errors: number; warnings: number; info: number };
  findings: Finding[];
}

export class AuditInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuditInputError";
  }
}

function emptyResult(target: string, mode: AuditMode): AuditResult {
  return {
    target,
    mode,
    passed: true,
    summary: { errors: 0, warnings: 0, info: 0 },
    findings: [],
  };
}

/** Scaffold orchestrator. Rule evaluation lands in the core-logic commit. */
export async function auditUrl(url: string, _options?: AuditOptions): Promise<AuditResult> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new AuditInputError(`Invalid URL: ${url}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new AuditInputError(`URL must use http:// or https://: ${url}`);
  }
  inspectRobots("");
  inspectHtml("");
  return emptyResult(url, "url");
}

/** Scaffold orchestrator. Rule evaluation lands in the core-logic commit. */
export async function auditDir(dirPath: string, _options?: AuditOptions): Promise<AuditResult> {
  const resolved = path.resolve(dirPath);
  if (!existsSync(resolved) || !statSync(resolved).isDirectory()) {
    throw new AuditInputError(`Directory not found: ${dirPath}`);
  }
  const indexPath = path.join(resolved, "index.html");
  if (!existsSync(indexPath)) {
    throw new AuditInputError(`Missing index.html in ${dirPath}`);
  }
  inspectRobots("");
  inspectHtml("");
  return emptyResult(dirPath, "dir");
}

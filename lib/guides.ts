import fs from "node:fs";
import path from "node:path";

export interface StaffGuide {
  slug: string;
  fileName: string;
  title: string;
  target: string;
  screenUrl: string;
  permission: string;
  lastVerified: string;
  relatedIssue: string;
  summary: string;
  bodyMarkdown: string;
}

const GUIDE_DIR = path.join(process.cwd(), "docs", "user-guide");

function cleanCellValue(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("<") && trimmed.endsWith(">")) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function parseMetaTable(lines: string[], startIndex: number): {
  meta: Record<string, string>;
  endIndex: number;
} {
  const meta: Record<string, string> = {};
  let index = startIndex;

  while (index < lines.length) {
    const trimmed = lines[index].trim();
    if (!trimmed.startsWith("|")) break;

    const cells = trimmed
      .slice(1, trimmed.endsWith("|") ? -1 : trimmed.length)
      .split("|")
      .map((cell) => cell.trim());

    if (cells.length >= 2) {
      const key = cells[0];
      const isSeparator = key.length > 0 && /^[-:\s]+$/.test(key);
      if (!isSeparator && key !== "항목") {
        meta[key] = cleanCellValue(cells.slice(1).join(" | "));
      }
    }
    index += 1;
  }

  return { meta, endIndex: index };
}

function extractSummary(bodyLines: string[]): string {
  const start = bodyLines.findIndex((line) => line.trim().startsWith("## 1."));
  if (start === -1) return "";

  const collected: string[] = [];
  for (let i = start + 1; i < bodyLines.length; i += 1) {
    const trimmed = bodyLines[i].trim();
    if (trimmed.startsWith("## ") || trimmed.startsWith("### ")) break;
    if (trimmed.length === 0) {
      if (collected.length > 0) break;
      continue;
    }
    if (trimmed.startsWith(">") || trimmed.startsWith("|")) continue;
    collected.push(trimmed.replaceAll("**", "").replaceAll("`", ""));
    if (collected.length >= 3) break;
  }

  return collected.join(" ").trim();
}

export function parseStaffGuideMarkdown(fileName: string, markdown: string): StaffGuide {
  const slug = fileName.replace(/\.md$/i, "");
  const lines = markdown.split(/\r?\n/);
  const h1Index = lines.findIndex((line) => line.startsWith("# "));
  const title = h1Index >= 0 ? lines[h1Index].slice(2).trim() : slug;

  let cursor = h1Index >= 0 ? h1Index + 1 : 0;
  while (cursor < lines.length && lines[cursor].trim() === "") {
    cursor += 1;
  }

  let meta: Record<string, string> = {};
  if (cursor < lines.length && lines[cursor].trim().startsWith("|")) {
    const parsed = parseMetaTable(lines, cursor);
    meta = parsed.meta;
    cursor = parsed.endIndex;
  }

  const bodyLines = lines.slice(cursor);
  while (bodyLines.length > 0 && bodyLines[0].trim() === "") {
    bodyLines.shift();
  }

  return {
    slug,
    fileName,
    title,
    target: meta["대상"] ?? "",
    screenUrl: meta["화면 주소"] ?? "",
    permission: meta["필요한 권한"] ?? "",
    lastVerified: meta["최종 확인"] ?? "",
    relatedIssue: meta["관련 이슈"] ?? "",
    summary: extractSummary(bodyLines),
    bodyMarkdown: bodyLines.join("\n").trim(),
  };
}

export function getStaffGuides(): StaffGuide[] {
  if (!fs.existsSync(GUIDE_DIR)) return [];
  return fs
    .readdirSync(GUIDE_DIR)
    .filter((name) => name.endsWith(".md"))
    .sort()
    .map((fileName) => {
      const markdown = fs.readFileSync(path.join(GUIDE_DIR, fileName), "utf8");
      return parseStaffGuideMarkdown(fileName, markdown);
    })
    .sort((a, b) => a.title.localeCompare(b.title, "ko"));
}

export function getStaffGuideBySlug(slug: string): StaffGuide | null {
  return getStaffGuides().find((guide) => guide.slug === slug) ?? null;
}

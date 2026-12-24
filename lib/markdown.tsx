import React from "react";

/**
 * 외부 의존성 없는 XSS-안전 마크다운 렌더러.
 *
 * `dangerouslySetInnerHTML`을 전혀 쓰지 않고 React 엘리먼트로만 트리를 만든다.
 * 링크는 `http:`, `https:`, 루트 상대 경로(`/` — `//` 제외)만 허용하고
 * `javascript:`·`data:` 등 위험 스킴은 일반 텍스트로 내린다.
 */
export function isSafeHref(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function isExternalHref(href: string): boolean {
  return href.startsWith("http://") || href.startsWith("https://");
}

function renderLink(label: string, href: string, key: string): React.ReactNode {
  if (!isSafeHref(href)) {
    return label;
  }
  const external = isExternalHref(href);
  return (
    <a
      key={key}
      href={href.trim()}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      style={{ color: "var(--color-accent)", textDecoration: "underline" }}
    >
      {label}
    </a>
  );
}

interface InlineToken {
  type: "text" | "code" | "bold" | "link";
  value: string;
  href?: string;
}

function findNextInlineToken(text: string, from: number): {
  index: number;
  end: number;
  token: InlineToken;
} | null {
  const candidates: Array<{ index: number; end: number; token: InlineToken }> = [];

  const codeStart = text.indexOf("`", from);
  if (codeStart !== -1) {
    const codeEnd = text.indexOf("`", codeStart + 1);
    if (codeEnd !== -1) {
      candidates.push({
        index: codeStart,
        end: codeEnd + 1,
        token: { type: "code", value: text.slice(codeStart + 1, codeEnd) },
      });
    }
  }

  const boldStart = text.indexOf("**", from);
  if (boldStart !== -1) {
    const boldEnd = text.indexOf("**", boldStart + 2);
    if (boldEnd !== -1) {
      candidates.push({
        index: boldStart,
        end: boldEnd + 2,
        token: { type: "bold", value: text.slice(boldStart + 2, boldEnd) },
      });
    }
  }

  const autoStart = text.indexOf("<http", from);
  if (autoStart !== -1) {
    const autoEnd = text.indexOf(">", autoStart + 1);
    if (autoEnd !== -1) {
      const url = text.slice(autoStart + 1, autoEnd);
      if (url.startsWith("http://") || url.startsWith("https://")) {
        candidates.push({
          index: autoStart,
          end: autoEnd + 1,
          token: { type: "link", value: url, href: url },
        });
      }
    }
  }

  const linkStart = text.indexOf("[", from);
  if (linkStart !== -1) {
    const mid = text.indexOf("](", linkStart + 1);
    if (mid !== -1) {
      const close = text.indexOf(")", mid + 2);
      if (close !== -1) {
        candidates.push({
          index: linkStart,
          end: close + 1,
          token: {
            type: "link",
            value: text.slice(linkStart + 1, mid),
            href: text.slice(mid + 2, close),
          },
        });
      }
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.index - b.index);
  return candidates[0];
}

export function renderInline(text: string, keyPrefix = "inline"): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let seq = 0;

  while (cursor < text.length) {
    const next = findNextInlineToken(text, cursor);
    if (!next) {
      nodes.push(text.slice(cursor));
      break;
    }
    if (next.index > cursor) {
      nodes.push(text.slice(cursor, next.index));
    }
    const key = `${keyPrefix}-${seq}`;
    seq += 1;

    if (next.token.type === "code") {
      nodes.push(
        <code
          key={key}
          style={{
            background: "var(--color-surface)",
            padding: "1px 5px",
            borderRadius: "var(--radius-sm)",
            fontSize: "0.9em",
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            wordBreak: "break-word",
          }}
        >
          {next.token.value}
        </code>
      );
    } else if (next.token.type === "bold") {
      nodes.push(<strong key={key}>{renderInline(next.token.value, `${key}-b`)}</strong>);
    } else if (next.token.type === "link" && next.token.href) {
      nodes.push(renderLink(next.token.value, next.token.href, key));
    }
    cursor = next.end;
  }

  return nodes;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim();
  const inner = trimmed.slice(
    trimmed.startsWith("|") ? 1 : 0,
    trimmed.endsWith("|") ? trimmed.length - 1 : trimmed.length
  );
  return inner.split("|").map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((cell) => cell.length > 0 && /^:?-{3,}:?$/.test(cell));
}

function isOrderedListLine(line: string): boolean {
  const dotIdx = line.indexOf(". ");
  if (dotIdx <= 0 || dotIdx > 4) return false;
  const prefix = line.slice(0, dotIdx);
  return /^\d+$/.test(prefix);
}

function stripOrderedPrefix(line: string): string {
  const dotIdx = line.indexOf(". ");
  return dotIdx === -1 ? line : line.slice(dotIdx + 2);
}

function isUnorderedListLine(line: string): boolean {
  return line.startsWith("- ") || line.startsWith("* ");
}

function isBlockStart(lines: string[], index: number): boolean {
  const trimmed = lines[index].trim();
  if (trimmed === "") return true;
  if (trimmed.startsWith("```") || trimmed.startsWith(">") || trimmed.startsWith("#")) return true;
  if (isUnorderedListLine(trimmed) || isOrderedListLine(trimmed)) return true;
  if (trimmed.startsWith("|") && index + 1 < lines.length && isTableSeparator(lines[index + 1])) {
    return true;
  }
  return false;
}

function parseCodeBlock(lines: string[], start: number): { node: React.ReactNode; nextIndex: number } {
  let i = start + 1;
  const codeLines: string[] = [];
  while (i < lines.length && !lines[i].trim().startsWith("```")) {
    codeLines.push(lines[i]);
    i += 1;
  }
  const node = (
    <pre
      key={`block-${start}`}
      style={{
        overflowX: "auto",
        background: "var(--color-surface)",
        border: "1px solid var(--color-divider)",
        padding: "12px 14px",
        margin: "0 0 16px",
        fontSize: "13px",
        lineHeight: 1.55,
      }}
    >
      <code style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
        {codeLines.join("\n")}
      </code>
    </pre>
  );
  return { node, nextIndex: i < lines.length ? i + 1 : i };
}

function parseTableBlock(lines: string[], start: number): { node: React.ReactNode; nextIndex: number } {
  const headers = splitTableRow(lines[start]);
  let i = start + 2;
  const rows: string[][] = [];
  while (i < lines.length && lines[i].trim().startsWith("|")) {
    rows.push(splitTableRow(lines[i]));
    i += 1;
  }
  const node = (
    <div
      key={`block-${start}`}
      className="table-wrap"
      style={{ overflowX: "auto", margin: "0 0 20px" }}
    >
      <table className="table" style={{ minWidth: 320 }}>
        <thead>
          <tr>
            {headers.map((header, idx) => (
              <th key={`th-${idx}`}>{renderInline(header, `th-${start}-${idx}`)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIdx) => (
            <tr key={`tr-${rowIdx}`}>
              {headers.map((_, colIdx) => (
                <td key={`td-${rowIdx}-${colIdx}`} style={{ verticalAlign: "top" }}>
                  {renderInline(row[colIdx] ?? "", `td-${start}-${rowIdx}-${colIdx}`)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  return { node, nextIndex: i };
}

function parseListBlock(
  lines: string[],
  start: number,
  ordered: boolean
): { node: React.ReactNode; nextIndex: number } {
  let i = start;
  const items: string[] = [];
  const matcher = ordered ? isOrderedListLine : isUnorderedListLine;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (matcher(trimmed)) {
      items.push(ordered ? stripOrderedPrefix(trimmed) : trimmed.slice(2));
      i += 1;
      continue;
    }
    if (
      trimmed.length > 0 &&
      lines[i].startsWith("  ") &&
      items.length > 0 &&
      !isBlockStart(lines, i)
    ) {
      items[items.length - 1] = `${items[items.length - 1]} ${trimmed}`;
      i += 1;
      continue;
    }
    break;
  }

  const ListTag = ordered ? "ol" : "ul";
  const node = (
    <ListTag
      key={`block-${start}`}
      style={{
        margin: "0 0 16px",
        paddingLeft: "22px",
        listStyleType: ordered ? "decimal" : "disc",
        lineHeight: 1.7,
      }}
    >
      {items.map((item, idx) => (
        <li key={`li-${idx}`} style={{ marginBottom: 4 }}>
          {renderInline(item, `li-${start}-${idx}`)}
        </li>
      ))}
    </ListTag>
  );
  return { node, nextIndex: i };
}

function parseHeadingBlock(trimmed: string, key: string): React.ReactNode | null {
  if (trimmed.startsWith("#### ")) {
    return (
      <h4 key={key} style={{ fontSize: 16, marginTop: 20, marginBottom: 8 }}>
        {renderInline(trimmed.slice(5), key)}
      </h4>
    );
  }
  if (trimmed.startsWith("### ")) {
    return (
      <h3 key={key} style={{ fontSize: 18, marginTop: 24, marginBottom: 10 }}>
        {renderInline(trimmed.slice(4), key)}
      </h3>
    );
  }
  if (trimmed.startsWith("## ") || trimmed.startsWith("# ")) {
    const text = trimmed.startsWith("## ") ? trimmed.slice(3) : trimmed.slice(2);
    return (
      <h2
        key={key}
        style={{
          fontSize: 22,
          marginTop: 32,
          marginBottom: 12,
          paddingBottom: 6,
          borderBottom: "1px solid var(--color-divider)",
        }}
      >
        {renderInline(text, key)}
      </h2>
    );
  }
  return null;
}

export function MarkdownContent({ markdown }: Readonly<{ markdown: string }>) {
  const lines = markdown.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (trimmed === "") {
      i += 1;
      continue;
    }

    if (trimmed.startsWith("```")) {
      const parsed = parseCodeBlock(lines, i);
      blocks.push(parsed.node);
      i = parsed.nextIndex;
      continue;
    }

    const heading = parseHeadingBlock(trimmed, `h-${i}`);
    if (heading) {
      blocks.push(heading);
      i += 1;
      continue;
    }

    if (trimmed.startsWith("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const parsed = parseTableBlock(lines, i);
      blocks.push(parsed.node);
      i = parsed.nextIndex;
      continue;
    }

    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      const start = i;
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().slice(1).trim());
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`q-${start}`}
          style={{
            margin: "0 0 16px",
            padding: "10px 14px",
            borderLeft: "3px solid var(--color-accent)",
            background: "var(--color-surface)",
            fontSize: 14,
            lineHeight: 1.65,
          }}
        >
          {renderInline(quoteLines.join(" "), `q-${start}`)}
        </blockquote>
      );
      continue;
    }

    if (isOrderedListLine(trimmed)) {
      const parsed = parseListBlock(lines, i, true);
      blocks.push(parsed.node);
      i = parsed.nextIndex;
      continue;
    }

    if (isUnorderedListLine(trimmed)) {
      const parsed = parseListBlock(lines, i, false);
      blocks.push(parsed.node);
      i = parsed.nextIndex;
      continue;
    }

    const paragraphLines: string[] = [];
    const start = i;
    while (i < lines.length && !isBlockStart(lines, i)) {
      paragraphLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push(
      <p key={`p-${start}`} style={{ margin: "0 0 14px", lineHeight: 1.7, wordBreak: "keep-all" }}>
        {renderInline(paragraphLines.join(" "), `p-${start}`)}
      </p>
    );
  }

  return <div className="guide-markdown">{blocks}</div>;
}

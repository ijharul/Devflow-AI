import { Fragment } from 'react';
import CodeBlock from './CodeBlock';

const FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})\s*([^\s`~]*)(?:\s+(.*))?$/;
const HR_RE = /^ {0,3}(?:(\*\s*){3,}|(-\s*){3,}|(_\s*){3,})$/;
const HEADING_RE = /^ {0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/;
const BLOCKQUOTE_RE = /^ {0,3}> ?(.*)$/;
const UL_ITEM_RE = /^( *)([-*+])\s+(.*)$/;
const OL_ITEM_RE = /^( *)(\d+)[.)]\s+(.*)$/;
const TABLE_DELIM_CELL_RE = /^\s*:?-{3,}:?\s*$/;

function isSafeUrl(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isWordChar(ch) {
  return ch !== '' && /[a-zA-Z0-9_]/.test(ch);
}

function splitTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) trimmed = trimmed.slice(0, -1);

  const cells = [];
  let current = '';
  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed[i] === '\\' && trimmed[i + 1] === '|') {
      current += '|';
      i += 1;
    } else if (trimmed[i] === '|') {
      cells.push(current.trim());
      current = '';
    } else {
      current += trimmed[i];
    }
  }
  cells.push(current.trim());
  return cells;
}

function isTableDelimiterLine(line) {
  if (!line || !line.includes('|')) return false;
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((cell) => TABLE_DELIM_CELL_RE.test(cell));
}

function getColumnAlignment(cell) {
  const trimmed = cell.trim();
  const left = trimmed.startsWith(':');
  const right = trimmed.endsWith(':');
  if (left && right) return 'center';
  if (right) return 'right';
  return 'left';
}

function findMatchingBackticks(text, startIndex, tickCount) {
  let i = startIndex + tickCount;
  while (i < text.length) {
    if (text[i] === '`') {
      let end = i;
      while (end < text.length && text[end] === '`') end += 1;
      if (end - i === tickCount) return i;
      i = end;
    } else {
      i += 1;
    }
  }
  return -1;
}

function findClosingDelimiter(text, startIndex, delim, boundaryAware) {
  const len = delim.length;
  let i = startIndex + len;
  while (i <= text.length - len) {
    if (text[i] === '\\' && i + 1 < text.length) {
      i += 2;
      continue;
    }
    if (text[i] === '`') {
      let end = i;
      while (end < text.length && text[end] === '`') end += 1;
      const close = findMatchingBackticks(text, i, end - i);
      if (close !== -1) {
        i = close + (end - i);
        continue;
      }
      i = end;
      continue;
    }
    if (text.startsWith(delim, i)) {
      const prevChar = text[i - 1] || '';
      const nextChar = text[i + len] || '';
      if (prevChar !== ' ' && prevChar !== '\t') {
        if (!boundaryAware || !isWordChar(nextChar)) {
          return i;
        }
      }
    }
    i += 1;
  }
  return -1;
}

function parseLinkDestination(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return { url: '', title: undefined };

  if (trimmed.startsWith('<')) {
    const closeAngle = trimmed.indexOf('>');
    if (closeAngle !== -1) {
      const url = trimmed.slice(1, closeAngle).trim();
      const rest = trimmed.slice(closeAngle + 1).trim();
      if (!rest) return { url, title: undefined };
      const titleMatch = rest.match(/^(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')$/);
      if (titleMatch) {
        const rawTitle = titleMatch[1] ?? titleMatch[2] ?? '';
        return { url, title: rawTitle.replace(/\\(["'\\])/g, '$1') };
      }
      return { url: '', title: undefined };
    }
  }

  const match = trimmed.match(/^(\S+)(?:\s+(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'))?$/);
  if (match) {
    const url = match[1];
    const rawTitle = match[2] ?? match[3];
    const title = rawTitle !== undefined ? rawTitle.replace(/\\(["'\\])/g, '$1') : undefined;
    return { url, title };
  }

  return { url: '', title: undefined };
}

function parseLinkAt(text, startIndex) {
  if (text[startIndex] !== '[') return null;
  let depth = 0;
  let closeBracket = -1;
  for (let i = startIndex; i < text.length; i += 1) {
    if (text[i] === '\\' && i + 1 < text.length) {
      i += 1;
      continue;
    }
    if (text[i] === '[') depth += 1;
    else if (text[i] === ']') {
      depth -= 1;
      if (depth === 0) {
        closeBracket = i;
        break;
      }
    }
  }
  if (closeBracket === -1 || text[closeBracket + 1] !== '(') return null;

  let parenDepth = 0;
  let closeParen = -1;
  for (let i = closeBracket + 1; i < text.length; i += 1) {
    if (text[i] === '\\' && i + 1 < text.length) {
      i += 1;
      continue;
    }
    if (text[i] === '(') parenDepth += 1;
    else if (text[i] === ')') {
      parenDepth -= 1;
      if (parenDepth === 0) {
        closeParen = i;
        break;
      }
    }
  }
  if (closeParen === -1) return null;

  const label = text.slice(startIndex + 1, closeBracket);
  const { url, title } = parseLinkDestination(text.slice(closeBracket + 2, closeParen));
  return { label, url, title, endIndex: closeParen + 1 };
}

function renderInline(text, keyPrefix = 'in', inLink = false) {
  if (!text) return null;
  const nodes = [];
  let buffer = '';
  let i = 0;
  let tokenIdx = 0;

  const flushBuffer = () => {
    if (buffer) {
      nodes.push(<Fragment key={`${keyPrefix}-t-${tokenIdx}`}>{buffer}</Fragment>);
      tokenIdx += 1;
      buffer = '';
    }
  };

  while (i < text.length) {
    const ch = text[i];

    // Escaped punctuation
    if (ch === '\\' && i + 1 < text.length && /[\\`*_{}[\]()#+\-.!|>~]/.test(text[i + 1])) {
      buffer += text[i + 1];
      i += 2;
      continue;
    }

    // Explicit line break sentinel
    if (ch === '\n') {
      flushBuffer();
      nodes.push(<br key={`${keyPrefix}-br-${tokenIdx}`} />);
      tokenIdx += 1;
      i += 1;
      continue;
    }

    // Inline code span
    if (ch === '`') {
      let end = i;
      while (end < text.length && text[end] === '`') end += 1;
      const tickCount = end - i;
      const close = findMatchingBackticks(text, i, tickCount);
      if (close !== -1) {
        flushBuffer();
        let codeText = text.slice(i + tickCount, close);
        if (codeText.length >= 2 && codeText.startsWith(' ') && codeText.endsWith(' ') && /[^ ]/.test(codeText)) {
          codeText = codeText.slice(1, -1);
        }
        nodes.push(
          <code
            key={`${keyPrefix}-c-${tokenIdx}`}
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '0.84em',
              background: 'var(--bg-muted)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-xs)',
              padding: '0.1em 0.35em',
              color: 'var(--text-1)',
              wordBreak: 'break-word',
            }}
          >
            {codeText}
          </code>
        );
        tokenIdx += 1;
        i = close + tickCount;
        continue;
      }
      buffer += text.slice(i, end);
      i = end;
      continue;
    }

    // Link [label](url)
    if (ch === '[') {
      const link = parseLinkAt(text, i);
      if (link) {
        flushBuffer();
        if (!inLink && isSafeUrl(link.url)) {
          nodes.push(
            <a
              key={`${keyPrefix}-a-${tokenIdx}`}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              title={link.title || undefined}
              style={{
                color: 'var(--accent)',
                textDecoration: 'underline',
                textUnderlineOffset: '2px',
                wordBreak: 'break-word',
              }}
            >
              {renderInline(link.label, `${keyPrefix}-al-${tokenIdx}`, true)}
            </a>
          );
        } else {
          nodes.push(
            <Fragment key={`${keyPrefix}-pt-${tokenIdx}`}>
              {renderInline(link.label, `${keyPrefix}-pl-${tokenIdx}`, inLink)}
            </Fragment>
          );
        }
        tokenIdx += 1;
        i = link.endIndex;
        continue;
      }
    }

    // Bold + Italic *** or ___
    if ((ch === '*' || ch === '_') && text.startsWith(ch.repeat(3), i)) {
      const prevChar = text[i - 1] || '';
      const nextChar = text[i + 3] || '';
      const boundaryAware = ch === '_';
      if ((!boundaryAware || !isWordChar(prevChar)) && nextChar && nextChar !== ' ' && nextChar !== '\t') {
        const close = findClosingDelimiter(text, i, ch.repeat(3), boundaryAware);
        if (close !== -1 && close > i + 3) {
          flushBuffer();
          const inner = text.slice(i + 3, close);
          nodes.push(
            <strong key={`${keyPrefix}-bi-${tokenIdx}`} style={{ fontWeight: 700, color: 'var(--text-1)' }}>
              <em>{renderInline(inner, `${keyPrefix}-bi-i-${tokenIdx}`, inLink)}</em>
            </strong>
          );
          tokenIdx += 1;
          i = close + 3;
          continue;
        }
      }
    }

    // Bold ** or __
    if ((ch === '*' || ch === '_') && text.startsWith(ch.repeat(2), i)) {
      const prevChar = text[i - 1] || '';
      const nextChar = text[i + 2] || '';
      const boundaryAware = ch === '_';
      if ((!boundaryAware || !isWordChar(prevChar)) && nextChar && nextChar !== ' ' && nextChar !== '\t') {
        const close = findClosingDelimiter(text, i, ch.repeat(2), boundaryAware);
        if (close !== -1 && close > i + 2) {
          flushBuffer();
          const inner = text.slice(i + 2, close);
          nodes.push(
            <strong key={`${keyPrefix}-b-${tokenIdx}`} style={{ fontWeight: 600, color: 'var(--text-1)' }}>
              {renderInline(inner, `${keyPrefix}-b-i-${tokenIdx}`, inLink)}
            </strong>
          );
          tokenIdx += 1;
          i = close + 2;
          continue;
        }
      }
    }

    // Italic * or _
    if (ch === '*' || ch === '_') {
      const prevChar = text[i - 1] || '';
      const nextChar = text[i + 1] || '';
      const boundaryAware = ch === '_';
      if ((!boundaryAware || !isWordChar(prevChar)) && nextChar && nextChar !== ' ' && nextChar !== '\t' && nextChar !== ch) {
        const close = findClosingDelimiter(text, i, ch, boundaryAware);
        if (close !== -1 && close > i + 1) {
          flushBuffer();
          const inner = text.slice(i + 1, close);
          nodes.push(
            <em key={`${keyPrefix}-em-${tokenIdx}`} style={{ fontStyle: 'italic' }}>
              {renderInline(inner, `${keyPrefix}-em-i-${tokenIdx}`, inLink)}
            </em>
          );
          tokenIdx += 1;
          i = close + 1;
          continue;
        }
      }
    }

    // Strikethrough ~~text~~
    if (ch === '~' && text.startsWith('~~', i)) {
      const nextChar = text[i + 2] || '';
      if (nextChar && nextChar !== ' ' && nextChar !== '\t') {
        const close = findClosingDelimiter(text, i, '~~', false);
        if (close !== -1 && close > i + 2) {
          flushBuffer();
          const inner = text.slice(i + 2, close);
          nodes.push(
            <del key={`${keyPrefix}-del-${tokenIdx}`} style={{ opacity: 0.75 }}>
              {renderInline(inner, `${keyPrefix}-del-i-${tokenIdx}`, inLink)}
            </del>
          );
          tokenIdx += 1;
          i = close + 2;
          continue;
        }
      }
    }

    buffer += ch;
    i += 1;
  }

  flushBuffer();
  return nodes;
}

function parseList(lines, startIndex, keyPrefix) {
  const firstUl = UL_ITEM_RE.exec(lines[startIndex]);
  const firstOl = OL_ITEM_RE.exec(lines[startIndex]);
  const ordered = Boolean(firstOl);
  const baseIndent = (firstUl || firstOl)[1].length;
  const itemRe = ordered ? OL_ITEM_RE : UL_ITEM_RE;
  const startNum = ordered ? parseInt(firstOl[2], 10) : 1;

  const items = [];
  let i = startIndex;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) break;

    const sameMatch = itemRe.exec(line);
    if (sameMatch && sameMatch[1].length === baseIndent) {
      items.push({ textLines: [sameMatch[3]], children: [] });
      i += 1;
      continue;
    }

    const anyListMatch = UL_ITEM_RE.exec(line) || OL_ITEM_RE.exec(line);
    if (anyListMatch && anyListMatch[1].length > baseIndent && items.length > 0) {
      const nested = parseList(lines, i, `${keyPrefix}-sub-${items.length - 1}`);
      items[items.length - 1].children.push(nested.element);
      i = nested.nextIndex;
      continue;
    }

    if (anyListMatch && anyListMatch[1].length <= baseIndent) {
      break;
    }

    // Continuation line for the current list item
    if (items.length > 0 && (line.startsWith('  ') || line.startsWith('\t'))) {
      items[items.length - 1].textLines.push(line.trim());
      i += 1;
      continue;
    }

    break;
  }

  const ListTag = ordered ? 'ol' : 'ul';
  const element = (
    <ListTag
      key={keyPrefix}
      start={ordered && startNum !== 1 ? startNum : undefined}
      style={{
        margin: '0.6rem 0',
        paddingLeft: '1.375rem',
        listStyleType: ordered ? 'decimal' : 'disc',
        color: 'var(--text-2)',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.3rem',
      }}
    >
      {items.map((item, idx) => (
        <li key={`${keyPrefix}-li-${idx}`} style={{ lineHeight: 1.65 }}>
          <span>{renderInline(item.textLines.join(' '), `${keyPrefix}-li-${idx}`)}</span>
          {item.children}
        </li>
      ))}
    </ListTag>
  );

  return { element, nextIndex: i };
}

function isTableStart(lines, index) {
  if (index + 1 >= lines.length) return false;
  const headerLine = lines[index];
  const delimLine = lines[index + 1];
  if (!headerLine || !headerLine.includes('|') || !isTableDelimiterLine(delimLine)) return false;
  const headerCells = splitTableRow(headerLine);
  const delimCells = splitTableRow(delimLine);
  return headerCells.length > 0 && delimCells.length === headerCells.length;
}

function isBlockStart(lines, index) {
  const line = lines[index];
  if (!line || !line.trim()) return true;
  if (FENCE_OPEN_RE.test(line)) return true;
  if (HR_RE.test(line)) return true;
  if (HEADING_RE.test(line)) return true;
  if (BLOCKQUOTE_RE.test(line)) return true;
  if (UL_ITEM_RE.test(line) || OL_ITEM_RE.test(line)) return true;
  if (isTableStart(lines, index)) return true;
  return false;
}

const HEADING_STYLES = {
  1: { fontFamily: 'var(--font-display)', fontSize: '1.35rem', fontWeight: 600, marginTop: '1.25rem', marginBottom: '0.5rem', lineHeight: 1.25 },
  2: { fontFamily: 'var(--font-sans)', fontSize: '1.2rem', fontWeight: 700, marginTop: '1.15rem', marginBottom: '0.45rem', lineHeight: 1.3 },
  3: { fontFamily: 'var(--font-sans)', fontSize: '1.05rem', fontWeight: 700, marginTop: '1rem', marginBottom: '0.35rem', lineHeight: 1.35 },
  4: { fontFamily: 'var(--font-sans)', fontSize: '0.95rem', fontWeight: 600, marginTop: '0.9rem', marginBottom: '0.3rem', lineHeight: 1.4 },
  5: { fontFamily: 'var(--font-sans)', fontSize: '0.875rem', fontWeight: 600, marginTop: '0.8rem', marginBottom: '0.25rem', lineHeight: 1.4 },
  6: { fontFamily: 'var(--font-mono)', fontSize: '0.78rem', fontWeight: 600, marginTop: '0.75rem', marginBottom: '0.25rem', letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--text-3)' },
};

function parseBlocks(lines, keyPrefix = 'blk') {
  const elements = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Skip empty lines
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Fenced code block (including unclosed fences at EOF)
    const fenceMatch = FENCE_OPEN_RE.exec(line);
    if (fenceMatch) {
      const fenceChars = fenceMatch[1];
      const fenceChar = fenceChars[0];
      const fenceLen = fenceChars.length;
      const lang = fenceMatch[2] || 'text';
      const metaTitle = fenceMatch[3] ? fenceMatch[3].trim() : undefined;
      const codeLines = [];
      i += 1;
      const closeRe = new RegExp(`^ {0,3}${fenceChar}{${fenceLen},}\\s*$`);
      while (i < lines.length && !closeRe.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // consume closing fence if present
      elements.push(
        <CodeBlock
          key={`${keyPrefix}-code-${i}`}
          code={codeLines.join('\n')}
          language={lang}
          title={metaTitle || undefined}
        />
      );
      continue;
    }

    // Horizontal rule
    if (HR_RE.test(line)) {
      elements.push(
        <hr
          key={`${keyPrefix}-hr-${i}`}
          style={{
            border: 'none',
            borderTop: '1px solid var(--border)',
            margin: '1.25rem 0',
          }}
        />
      );
      i += 1;
      continue;
    }

    // Headings (demoted one semantic level so pages keep a single primary <h1>)
    const headingMatch = HEADING_RE.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const semanticLevel = Math.min(6, level + 1);
      const HeadingTag = `h${semanticLevel}`;
      const text = headingMatch[2] || '';
      elements.push(
        <HeadingTag
          key={`${keyPrefix}-h-${i}`}
          style={{
            color: 'var(--text-1)',
            letterSpacing: level <= 2 ? '-0.015em' : undefined,
            ...HEADING_STYLES[level],
          }}
        >
          {renderInline(text, `${keyPrefix}-h-${i}`)}
        </HeadingTag>
      );
      i += 1;
      continue;
    }

    // Blockquote
    if (BLOCKQUOTE_RE.test(line)) {
      const quoteLines = [];
      while (i < lines.length && BLOCKQUOTE_RE.test(lines[i])) {
        quoteLines.push(BLOCKQUOTE_RE.exec(lines[i])[1]);
        i += 1;
      }
      elements.push(
        <blockquote
          key={`${keyPrefix}-bq-${i}`}
          style={{
            margin: '0.8rem 0',
            padding: '0.65rem 1rem',
            borderLeft: '3px solid var(--accent)',
            background: 'var(--bg-muted)',
            borderRadius: '0 var(--radius-sm) var(--radius-sm) 0',
            color: 'var(--text-2)',
          }}
        >
          {parseBlocks(quoteLines, `${keyPrefix}-bq-${i}`)}
        </blockquote>
      );
      continue;
    }

    // Markdown table
    if (isTableStart(lines, i)) {
      const headerCells = splitTableRow(line);
      const delimCells = splitTableRow(lines[i + 1]);
      const alignments = headerCells.map((_, idx) => getColumnAlignment(delimCells[idx] || ''));
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      elements.push(
        <div
          key={`${keyPrefix}-tbl-${i}`}
          style={{
            overflowX: 'auto',
            margin: '0.9rem 0',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-sm)',
          }}
        >
          <table
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              fontSize: '0.84rem',
              lineHeight: 1.5,
            }}
          >
            <thead>
              <tr style={{ background: 'var(--bg-muted)' }}>
                {headerCells.map((cell, idx) => (
                  <th
                    key={`${keyPrefix}-th-${i}-${idx}`}
                    style={{
                      textAlign: alignments[idx] || 'left',
                      padding: '0.55rem 0.75rem',
                      fontWeight: 600,
                      color: 'var(--text-1)',
                      borderBottom: '1px solid var(--border)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {renderInline(cell, `${keyPrefix}-th-${i}-${idx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIdx) => (
                <tr
                  key={`${keyPrefix}-tr-${i}-${rowIdx}`}
                  style={{
                    borderTop: rowIdx > 0 ? '1px solid var(--border-sub)' : undefined,
                  }}
                >
                  {headerCells.map((_, colIdx) => (
                    <td
                      key={`${keyPrefix}-td-${i}-${rowIdx}-${colIdx}`}
                      style={{
                        textAlign: alignments[colIdx] || 'left',
                        padding: '0.5rem 0.75rem',
                        color: 'var(--text-2)',
                        verticalAlign: 'top',
                      }}
                    >
                      {renderInline(row[colIdx] ?? '', `${keyPrefix}-td-${i}-${rowIdx}-${colIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Lists
    if (UL_ITEM_RE.test(line) || OL_ITEM_RE.test(line)) {
      const parsed = parseList(lines, i, `${keyPrefix}-list-${i}`);
      elements.push(parsed.element);
      i = parsed.nextIndex;
      continue;
    }

    // Paragraph (join soft-wrapped lines cleanly, honor trailing two-space hard breaks)
    const paraLines = [];
    while (i < lines.length && !isBlockStart(lines, i)) {
      paraLines.push(lines[i]);
      i += 1;
    }
    if (paraLines.length === 0) {
      paraLines.push(lines[i]);
      i += 1;
    }
    const joined = paraLines
      .map((pl, idx) => {
        if (idx === paraLines.length - 1) return pl.trim();
        if (/ {2,}$/.test(pl)) return `${pl.trim()}\n`;
        return `${pl.trim()} `;
      })
      .join('');

    elements.push(
      <p
        key={`${keyPrefix}-p-${i}`}
        style={{
          margin: '0.55rem 0',
          color: 'var(--text-2)',
          lineHeight: 1.7,
        }}
      >
        {renderInline(joined, `${keyPrefix}-p-${i}`)}
      </p>
    );
  }

  return elements;
}

export default function SafeMarkdown({ content, className = '' }) {
  if (typeof content !== 'string' || !content.trim()) {
    return null;
  }

  const normalized = content.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');

  return (
    <div
      className={className}
      style={{
        fontFamily: 'var(--font-sans)',
        fontSize: '0.9rem',
        color: 'var(--text-2)',
        lineHeight: 1.65,
        overflowWrap: 'break-word',
      }}
    >
      {parseBlocks(lines, 'md')}
    </div>
  );
}

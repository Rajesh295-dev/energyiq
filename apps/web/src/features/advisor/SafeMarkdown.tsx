import React from 'react';

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  // Tokenize **bold** and `code` safely without dangerouslySetInnerHTML
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let idx = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) {
      parts.push(text.slice(last, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-[#18271b]">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={`${keyPrefix}-c-${idx}`}
          className="rounded bg-[#eef0e6] px-1 py-0.5 font-mono text-[10.5px] text-[#1f3b24]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    }
    last = match.index + token.length;
    idx += 1;
  }
  if (last < text.length) {
    parts.push(text.slice(last));
  }
  return parts;
}

export function SafeMarkdown({ text, className = '' }: { text: string; className?: string }) {
  const lines = text.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let listOrdered = false;

  const flushList = (key: string) => {
    if (listItems.length === 0) return;
    if (listOrdered) {
      blocks.push(
        <ol key={key} className="my-1 list-decimal space-y-0.5 pl-4 text-xs leading-relaxed">
          {listItems.map((item, i) => (
            <li key={`${key}-${i}`}>{renderInline(item, `${key}-${i}`)}</li>
          ))}
        </ol>,
      );
    } else {
      blocks.push(
        <ul key={key} className="my-1 list-disc space-y-0.5 pl-4 text-xs leading-relaxed">
          {listItems.map((item, i) => (
            <li key={`${key}-${i}`}>{renderInline(item, `${key}-${i}`)}</li>
          ))}
        </ul>,
      );
    }
    listItems = [];
  };

  lines.forEach((rawLine, i) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`list-${i}`);
      return;
    }
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line);
    if (headingMatch) {
      flushList(`list-${i}`);
      blocks.push(
        <h3
          key={`h-${i}`}
          className="mt-1.5 text-[11.5px] font-bold tracking-tight text-[#1a3c22]"
        >
          {renderInline(headingMatch[2], `h-${i}`)}
        </h3>,
      );
      return;
    }
    const ulMatch = /^[-*]\s+(.+)$/.exec(line);
    if (ulMatch) {
      if (listItems.length > 0 && listOrdered) flushList(`list-${i}`);
      listOrdered = false;
      listItems.push(ulMatch[1]);
      return;
    }
    const olMatch = /^\d+\.\s+(.+)$/.exec(line);
    if (olMatch) {
      if (listItems.length > 0 && !listOrdered) flushList(`list-${i}`);
      listOrdered = true;
      listItems.push(olMatch[1]);
      return;
    }
    flushList(`list-${i}`);
    blocks.push(
      <p key={`p-${i}`} className="my-1 text-xs leading-relaxed">
        {renderInline(line, `p-${i}`)}
      </p>,
    );
  });
  flushList('list-end');

  return <div className={className}>{blocks}</div>;
}

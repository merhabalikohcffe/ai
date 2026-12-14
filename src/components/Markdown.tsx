import { ReactNode } from 'react';

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let i = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    const token = match[0];
    const key = `${keyPrefix}-i${i++}`;
    if (token.startsWith('**')) {
      nodes.push(
        <strong key={key} className="font-semibold text-inherit">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('`')) {
      nodes.push(
        <code key={key} className="rounded bg-black/[0.06] px-1.5 py-0.5 text-[0.85em] text-rose-600 dark:bg-white/10 dark:text-rose-300">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/\[([^\]]+)\]\(([^)]+)\)/);
      if (linkMatch) {
        nodes.push(
          <a
            key={key}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-600 underline decoration-blue-400/40 underline-offset-2 hover:text-blue-500 dark:text-blue-400"
          >
            {linkMatch[1]}
          </a>,
        );
      }
    } else {
      nodes.push(
        <em key={key} className="italic text-inherit">
          {token.slice(1, -1)}
        </em>,
      );
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

export default function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const segments = text.split(/```/);

  segments.forEach((segment, segIndex) => {
    if (segIndex % 2 === 1) {
      const newlineIdx = segment.indexOf('\n');
      const lang = newlineIdx > -1 ? segment.slice(0, newlineIdx).trim() : '';
      const code = newlineIdx > -1 ? segment.slice(newlineIdx + 1) : segment;
      blocks.push(
        <div key={`code-${segIndex}`} className="my-3 overflow-hidden rounded-xl border border-black/10 bg-[#0d0d0d]">
          {lang && (
            <div className="border-b border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-400">{lang}</div>
          )}
          <pre className="overflow-x-auto p-3 text-sm text-slate-200">
            <code>{code.replace(/\n$/, '')}</code>
          </pre>
        </div>,
      );
      return;
    }

    const lines = segment.split('\n');
    let listBuffer: { ordered: boolean; items: string[] } | null = null;

    const flushList = (key: string) => {
      if (!listBuffer) return;
      const { ordered, items } = listBuffer;
      const ListTag = ordered ? 'ol' : 'ul';
      blocks.push(
        <ListTag
          key={key}
          className={`my-2 space-y-1 pl-5 ${ordered ? 'list-decimal' : 'list-disc'} marker:text-black/40 dark:marker:text-white/40`}
        >
          {items.map((item, idx) => (
            <li key={`${key}-li${idx}`} className="text-inherit">{renderInline(item, `${key}-li${idx}`)}</li>
          ))}
        </ListTag>,
      );
      listBuffer = null;
    };

    lines.forEach((line, lineIdx) => {
      const key = `s${segIndex}-l${lineIdx}`;
      const headingMatch = line.match(/^(#{1,4})\s+(.*)$/);
      const bulletMatch = line.match(/^\s*[-*]\s+(.*)$/);
      const orderedMatch = line.match(/^\s*\d+[.)]\s+(.*)$/);

      if (bulletMatch) {
        if (!listBuffer || listBuffer.ordered) {
          flushList(`${key}-flush`);
          listBuffer = { ordered: false, items: [] };
        }
        listBuffer.items.push(bulletMatch[1]);
      } else if (orderedMatch) {
        if (!listBuffer || !listBuffer.ordered) {
          flushList(`${key}-flush`);
          listBuffer = { ordered: true, items: [] };
        }
        listBuffer.items.push(orderedMatch[1]);
      } else {
        flushList(`${key}-flush`);
        if (headingMatch) {
          const level = headingMatch[1].length;
          const sizes = ['text-xl', 'text-lg', 'text-base', 'text-base'];
          blocks.push(
            <div key={key} className={`mt-4 mb-1 font-semibold text-inherit ${sizes[level - 1]}`}>
              {renderInline(headingMatch[2], key)}
            </div>,
          );
        } else if (line.trim() === '') {
          if (blocks.length > 0 || segIndex > 0) blocks.push(<div key={key} className="h-2" />);
        } else {
          blocks.push(
            <p key={key} className="leading-relaxed text-inherit">
              {renderInline(line, key)}
            </p>,
          );
        }
      }
    });
    flushList(`s${segIndex}-end`);
  });

  return <div className="space-y-1 text-[15px]">{blocks}</div>;
}

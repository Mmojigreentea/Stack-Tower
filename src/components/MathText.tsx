import { useMemo } from 'react';
import katex from 'katex';

interface MathTextProps {
  text: string;
}

type Segment =
  | { kind: 'text'; value: string }
  | { kind: 'bold'; value: string }
  | { kind: 'inline'; value: string }
  | { kind: 'display'; value: string };

function tokenizeMathAndText(input: string): Segment[] {
  const segments: Segment[] = [];
  const regex = /\\\[([\s\S]*?)\\\]|\\\(([\s\S]*?)\\\)|\*\*([^*]+)\*\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: 'text', value: input.slice(lastIndex, match.index) });
    }
    if (match[1] !== undefined) {
      segments.push({ kind: 'display', value: match[1].trim() });
    } else if (match[2] !== undefined) {
      segments.push({ kind: 'inline', value: match[2].trim() });
    } else if (match[3] !== undefined) {
      segments.push({ kind: 'bold', value: match[3] });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < input.length) {
    segments.push({ kind: 'text', value: input.slice(lastIndex) });
  }
  return segments;
}

/**
 * Renders trusted hardcoded Vietnamese exam text with crisp KaTeX math expressions
 * for inline \( ... \), display \[ ... \], and **bold** emphasis.
 */
export function MathText({ text }: MathTextProps) {
  const rendered = useMemo(() => {
    const tokens = tokenizeMathAndText(text);
    return tokens.map((seg, i) => {
      if (seg.kind === 'text') {
        return (
          <span key={i} className="whitespace-pre-line">
            {seg.value}
          </span>
        );
      }
      if (seg.kind === 'bold') {
        return (
          <strong key={i} className="font-extrabold text-slate-950">
            {seg.value}
          </strong>
        );
      }
      const displayMode = seg.kind === 'display';
      const html = katex.renderToString(seg.value, {
        displayMode,
        throwOnError: false,
        strict: false,
        trust: false,
      });
      if (displayMode) {
        return (
          <div
            key={i}
            className="my-2.5 overflow-x-auto py-1 text-center text-[15px] text-slate-950 sm:text-base"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      }
      return (
        <span
          key={i}
          className="inline-block align-baseline text-slate-950"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      );
    });
  }, [text]);

  return <div className="math-prompt text-left text-[15px] leading-relaxed text-slate-800 sm:text-[15.5px]">{rendered}</div>;
}

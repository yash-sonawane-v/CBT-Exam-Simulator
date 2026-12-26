import React from 'react';
import katex from 'katex';

interface MathTextProps {
  text: string;
  className?: string;
}

interface Segment {
  type: 'text' | 'inline-math' | 'block-math';
  content: string;
}

function splitMathSegments(input: string): Segment[] {
  const segments: Segment[] = [];
  // Match $$...$$ first, then $...$ (non-greedy, not starting/ending with space when avoidable)
  const regex = /(\$\$[\s\S]+?\$\$|\$(?:\\.|[^$\n])+?\$)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: 'text',
        content: input.slice(lastIndex, match.index),
      });
    }
    const token = match[0];
    if (token.startsWith('$$') && token.endsWith('$$')) {
      segments.push({
        type: 'block-math',
        content: token.slice(2, -2).trim(),
      });
    } else {
      segments.push({
        type: 'inline-math',
        content: token.slice(1, -1).trim(),
      });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < input.length) {
    segments.push({
      type: 'text',
      content: input.slice(lastIndex),
    });
  }

  return segments;
}

export const MathText: React.FC<MathTextProps> = ({ text, className = '' }) => {
  if (!text) return null;
  const segments = splitMathSegments(text);

  return (
    <span className={`whitespace-pre-wrap break-words leading-relaxed ${className}`}>
      {segments.map((seg, index) => {
        if (seg.type === 'text') {
          return <React.Fragment key={index}>{seg.content}</React.Fragment>;
        }
        try {
          const html = katex.renderToString(seg.content, {
            displayMode: seg.type === 'block-math',
            throwOnError: false,
            strict: false,
          });
          if (seg.type === 'block-math') {
            return (
              <span
                key={index}
                className="my-2 block overflow-x-auto"
                dangerouslySetInnerHTML={{ __html: html }}
              />
            );
          }
          return (
            <span
              key={index}
              className="inline-block align-baseline"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        } catch {
          return <code key={index}>{seg.content}</code>;
        }
      })}
    </span>
  );
};

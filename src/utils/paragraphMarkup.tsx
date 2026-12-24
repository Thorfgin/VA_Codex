import React from 'react';

const MARKUP_TOKEN_REGEX =
  /(<\/?(?:b|i|u)>|<#[0-9a-fA-F]{6}>|<\/#[0-9a-fA-F]{6}>|<#[0-9a-fA-F]{3}>|<\/#[0-9a-fA-F]{3}>|<\/#>)/g;

type StackTag = 'b' | 'i' | 'u' | 'color';

interface StackFrame {
  tag: StackTag;
  color?: string;
  children: React.ReactNode[];
}

function wrapFrame(frame: StackFrame, key: string): React.ReactNode {
  switch (frame.tag) {
    case 'b':
      return (
        <strong key={key} className="font-semibold">
          {frame.children}
        </strong>
      );
    case 'i':
      return (
        <em key={key} className="italic">
          {frame.children}
        </em>
      );
    case 'u':
      return (
        <span
          key={key}
          className="underline decoration-current underline-offset-2"
        >
          {frame.children}
        </span>
      );
    case 'color':
      return (
        <span key={key} style={{ color: frame.color }}>
          {frame.children}
        </span>
      );
  }
}

export function stripParagraphMarkup(text: string): string {
  return text.replace(MARKUP_TOKEN_REGEX, '');
}

export function renderFormattedParagraph(text: string): React.ReactNode {
  if (!text) return null;

  const root: StackFrame = { tag: 'b', children: [] };
  const stack: StackFrame[] = [root];
  let lastIndex = 0;
  let keyCounter = 0;
  const nextKey = () => `mk-${keyCounter++}`;

  const regex = new RegExp(MARKUP_TOKEN_REGEX.source, 'g');
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      stack[stack.length - 1].children.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const lower = token.toLowerCase();

    if (lower === '<b>' || lower === '<i>' || lower === '<u>') {
      stack.push({ tag: lower.slice(1, 2) as 'b' | 'i' | 'u', children: [] });
    } else if (/^<#[0-9a-f]{3}([0-9a-f]{3})?>$/i.test(token)) {
      stack.push({ tag: 'color', color: token.slice(1, -1), children: [] });
    } else {
      let targetTag: StackTag | null = null;
      if (lower === '</b>') targetTag = 'b';
      else if (lower === '</i>') targetTag = 'i';
      else if (lower === '</u>') targetTag = 'u';
      else if (/^<\/#([0-9a-f]{3}([0-9a-f]{3})?)?>$/i.test(token)) {
        targetTag = 'color';
      }

      let matchIdx = -1;
      if (targetTag) {
        for (let i = stack.length - 1; i >= 1; i -= 1) {
          if (stack[i].tag === targetTag) {
            matchIdx = i;
            break;
          }
        }
      }

      if (matchIdx >= 1) {
        while (stack.length - 1 >= matchIdx) {
          const popped = stack.pop()!;
          const wrapped = wrapFrame(popped, nextKey());
          stack[stack.length - 1].children.push(wrapped);
        }
      } else {
        stack[stack.length - 1].children.push(token);
      }
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    stack[stack.length - 1].children.push(text.slice(lastIndex));
  }

  while (stack.length > 1) {
    const popped = stack.pop()!;
    const wrapped = wrapFrame(popped, nextKey());
    stack[stack.length - 1].children.push(wrapped);
  }

  return <>{root.children}</>;
}

"use client";

import { useEffect, useRef, useState } from "react";

export type Mention = { userId: string; displayName: string };
type Mark = Mention & { start: number };
type Context = { start: number; query: string };

function matches(body: string, mark: Mark) {
  const end = mark.start + mark.displayName.length + 1;
  return (mark.start === 0 || /\s/.test(body[mark.start - 1])) &&
    body.startsWith("@" + mark.displayName, mark.start) &&
    !/[\p{L}\p{M}\p{N}_-]/u.test(body[end] ?? "");
}

// Stored comments carry names and IDs, but no offsets. Never guess an ID for
// ambiguous names. New selections track the exact occurrence, even for namesakes.
export function restoreMarks(body: string, people: Mention[]): Mark[] {
  const marks: Mark[] = [];
  for (const person of [...people].sort((a, b) => b.displayName.length - a.displayName.length)) {
    if (!person.displayName || people.some(p => p.displayName === person.displayName && p.userId !== person.userId)) continue;
    let start = body.indexOf("@" + person.displayName);
    while (start !== -1) {
      const mark = { ...person, start };
      if (matches(body, mark) && !marks.some(m => m.start === start)) marks.push(mark);
      start = body.indexOf("@" + person.displayName, start + 1);
    }
  }
  return marks;
}

export function updateMarks(before: string, after: string, cursor: number, marks: Mark[]) {
  if (before === after) return marks;
  // Bound the unchanged prefix by the caret so deleting one of two identical
  // labels cannot transfer the deleted person's identity to the other label.
  let prefix = 0;
  while (prefix < cursor && before[prefix] === after[prefix]) prefix++;
  let suffix = 0;
  while (suffix < Math.min(before.length, after.length) - prefix &&
    before[before.length - suffix - 1] === after[after.length - suffix - 1]) suffix++;
  const result: Mark[] = [];
  for (const mark of marks) {
    if (mark.start + mark.displayName.length + 1 <= prefix) result.push(mark);
    else if (mark.start >= before.length - suffix) result.push({ ...mark, start: mark.start + after.length - before.length });
  }
  return result.filter(mark => matches(after, mark));
}

export function useCommentMentions<T>(
  initialBody: string, initialMentions: Mention[], limit: number,
  search: (query: string, signal: AbortSignal) => Promise<T[]>,
) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [body, setBody] = useState(initialBody);
  const [marks, setMarks] = useState(() => restoreMarks(initialBody, initialMentions));
  const [context, setContext] = useState<Context | null>(null);
  const [results, setResults] = useState<{ context: Context; items: T[] } | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [tooLong, setTooLong] = useState(false);
  const candidates = context && results?.context === context ? results.items : [];

  useEffect(() => {
    if (!context) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      const items = await search(context.query, controller.signal).catch(() => []);
      if (!controller.signal.aborted) setResults({ context, items });
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [context, search]);

  useEffect(() => {
    if (!context || !results || results.context !== context) return;
    const option = document.getElementById(textareaRef.current?.getAttribute("aria-activedescendant") ?? "");
    option?.scrollIntoView?.({ block: "nearest" });
  }, [context, results, activeIndex]);

  function updateMentionState(next: string, cursor: number) {
    const remaining = updateMarks(body, next, cursor, marks);
    setBody(next);
    setMarks(remaining);
    setTooLong(false);
    const start = next.slice(0, cursor).lastIndexOf("@");
    const query = next.slice(start + 1, cursor);
    if (start < 0 || (start > 0 && !/\s/.test(next[start - 1])) ||
      query.includes("\n") || remaining.some(m => m.start === start)) {
      setContext(null);
      return;
    }
    if (start !== context?.start || query !== context.query) {
      setActiveIndex(0);
      setContext({ start, query });
    }
  }

  function insert(person: Mention) {
    if (!context) return;
    const { start } = context;
    const textarea = textareaRef.current;
    const token = "@" + person.displayName + " ";
    const next = body.slice(0, start) + token + body.slice(textarea?.selectionEnd ?? body.length);
    setContext(null);
    if (next.length > limit) {
      setTooLong(true);
      return;
    }
    const cursor = start + token.length;
    setMarks([...updateMarks(body, next, cursor, marks), { ...person, start }]);
    setBody(next);
    requestAnimationFrame(() => {
      textarea?.focus();
      textarea?.setSelectionRange(cursor, cursor);
    });
  }

  function clear() {
    setContext(null);
    setBody("");
    setMarks([]);
    setTooLong(false);
  }

  return {
    body, textareaRef, clear, insert, tooLong, updateMentionState,
    marks,
    mentionedUserIds: [...new Set(marks.map(mark => mark.userId))],
    mentionOpen: !!context,
    setMentionOpen: (open: boolean) => { if (!open) setContext(null); },
    candidatesLoading: !!context && results?.context !== context,
    filteredCandidates: candidates,
    listActiveIndex: Math.min(activeIndex, candidates.length - 1),
    setActiveIndex,
  };
}

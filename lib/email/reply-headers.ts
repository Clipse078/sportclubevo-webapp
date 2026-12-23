/**
 * Provider-neutral, bounded reply headers. These are built from stored email
 * identities, never arbitrary headers supplied by the message composer.
 */
export type EmailReplyThread = {
  inReplyTo: string | null;
  references: readonly string[];
};

function safeMessageId(raw: string | null): string | null {
  if (typeof raw !== "string" || !raw || /[\x00-\x1f\x7f]/.test(raw)) return null;
  const plain = raw.trim().replace(/^<|>$/g, "");
  // Conservative dot-atom style identity; unusual/malformed ids stay
  // unthreaded rather than risking injected or ambiguous header values.
  if (plain.length > 250 || !/^[!-~]+$/.test(plain) ||
      !/^[^<>\s@]+@[^<>\s@]+$/.test(plain)) return null;
  return `<${plain}>`;
}

export function buildEmailReplyHeaders(thread: EmailReplyThread | undefined): Record<string, string> | undefined {
  if (!thread) return undefined;
  const parent = safeMessageId(thread.inReplyTo);
  if (!parent) return undefined;
  const recent = [parent];
  const seen = new Set(recent);
  let length = parent.length;
  // Keep recent known references, parent last; avoid oversized header lines.
  for (const raw of thread.references.slice(-20).reverse()) {
    const ref = safeMessageId(raw);
    if (!ref || seen.has(ref)) continue;
    if (length + 1 + ref.length > 900) break;
    recent.unshift(ref);
    seen.add(ref);
    length += 1 + ref.length;
  }
  return { "In-Reply-To": parent, References: recent.join(" ") };
}


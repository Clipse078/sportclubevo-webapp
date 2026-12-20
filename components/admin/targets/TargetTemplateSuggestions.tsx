"use client";

import { useState } from "react";
import { Sparkles, ChevronDown } from "lucide-react";
import { TARGET_TEMPLATES, CATEGORY_LABELS, type TargetTemplate } from "@/lib/targets/templates";

const CATEGORY_COLORS: Record<TargetTemplate["category"], string> = {
  SPORTLICHE_ENTWICKLUNG: "bg-blue-50 border-blue-200 text-blue-700",
  MITGLIEDERWACHSTUM: "bg-emerald-50 border-emerald-200 text-emerald-700",
  FINANZEN: "bg-amber-50 border-amber-200 text-amber-700",
  AUSBILDUNG: "bg-violet-50 border-violet-200 text-violet-700",
  MEDIEN_SOZIALES: "bg-pink-50 border-pink-200 text-pink-700",
  GOVERNANCE: "bg-[var(--surface-2)] border-slate-300 text-[var(--text-2)]",
};

type TargetTemplateSuggestionsProps = {
  onSelect: (template: TargetTemplate) => void;
};

export default function TargetTemplateSuggestions({ onSelect }: TargetTemplateSuggestionsProps) {
  const [expanded, setExpanded] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<TargetTemplate["category"] | "ALL">("ALL");

  const categories = Object.keys(CATEGORY_LABELS) as TargetTemplate["category"][];

  const filtered =
    selectedCategory === "ALL"
      ? TARGET_TEMPLATES
      : TARGET_TEMPLATES.filter((t) => t.category === selectedCategory);

  return (
    <section className="rounded-[28px] border border-[var(--border)] bg-[var(--surface-2)]/60 shadow-[0_10px_30px_rgba(15,23,42,0.04)]">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-4 p-6 text-left"
      >
        <div className="flex items-center gap-3">
          <Sparkles className="h-5 w-5 text-[var(--sce-primary)]" />
          <div>
            <p className="text-[1.02rem] font-semibold text-[var(--foreground)]">
              Vorlagen-Katalog
            </p>
            <p className="mt-0.5 text-sm text-[var(--muted)]">
              {TARGET_TEMPLATES.length} kuratierte Vorlagen für Sport-Vereinsziele
            </p>
          </div>
        </div>
        <ChevronDown
          className={`h-5 w-5 shrink-0 text-[var(--muted)] transition-transform ${expanded ? "rotate-180" : ""}`}
        />
      </button>

      {expanded ? (
        <div className="border-t border-[var(--border)] p-6 pt-4">
          <div className="mb-5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedCategory("ALL")}
              className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                selectedCategory === "ALL"
                  ? "border-[var(--sce-primary)] bg-[var(--sce-primary)] text-white"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)] hover:bg-[var(--surface-2)]"
              }`}
            >
              Alle ({TARGET_TEMPLATES.length})
            </button>
            {categories.map((cat) => {
              const count = TARGET_TEMPLATES.filter((t) => t.category === cat).length;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                    selectedCategory === cat
                      ? "border-[var(--sce-primary)] bg-[var(--sce-primary)] text-white"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)] hover:bg-[var(--surface-2)]"
                  }`}
                >
                  {CATEGORY_LABELS[cat]} ({count})
                </button>
              );
            })}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((template) => (
              <div
                key={template.id}
                className="rounded-[20px] border border-[var(--border)]/80 bg-[var(--surface-2)] p-4 transition hover:border-slate-300 hover:shadow-sm"
              >
                <div className="mb-3 flex items-start justify-between gap-2">
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${CATEGORY_COLORS[template.category]}`}
                  >
                    {CATEGORY_LABELS[template.category]}
                  </span>
                  {template.ageGroupHint ? (
                    <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[10px] text-[var(--muted)]">
                      {template.ageGroupHint}
                    </span>
                  ) : null}
                </div>

                <p className="text-[13px] font-semibold text-[var(--foreground)] leading-5">
                  {template.title}
                </p>
                <p className="mt-1 text-[11px] text-[var(--muted)] leading-4">
                  {template.description}
                </p>

                <div className="mt-3 flex flex-wrap gap-1">
                  {template.metrics.map((m) => (
                    <span
                      key={m.label}
                      className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[10px] text-[var(--text-2)]"
                    >
                      {m.label}
                    </span>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => onSelect(template)}
                  className="mt-4 w-full rounded-[14px] border border-[var(--sce-primary)]/20 bg-[var(--sce-primary)]/5 py-2 text-[12px] font-semibold text-[var(--sce-primary)] transition hover:bg-[var(--sce-primary)]/10"
                >
                  Vorlage verwenden
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}

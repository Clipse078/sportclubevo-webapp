"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

type Entry = { id: string; title: string };
const dragType = "application/x-sce-goal";

export function useGoalLinks(
  enabled: boolean,
  goals: readonly Entry[],
  strategies: readonly Entry[],
  links: ReadonlyMap<string, readonly Entry[]>,
) {
  const router = useRouter();
  const [dragging, drag] = useState<string | null>(null);
  const [editing, edit] = useState<string | null>(null);
  const [message, announce] = useState("");
  const [pending, transition] = useTransition();
  const saving = useRef(false);
  const trigger = useRef<HTMLButtonElement | null>(null);

  function eligible(goalId: string, strategyId: string) {
    return enabled && !pending && !saving.current && Boolean(strategyId.trim())
      && goals.some(g => g.id === goalId)
      && strategies.some(s => s.id === strategyId)
      && !links.get(goalId)?.some(link => link.id === strategyId);
  }

  function close() {
    edit(null);
    trigger.current?.focus();
    trigger.current = null;
  }

  function assign(targetId: string, clubStrategyId: string) {
    if (!eligible(targetId, clubStrategyId)) return;
    const destination = strategies.find(s => s.id === clubStrategyId)!;
    saving.current = true;
    drag(null);
    edit(null);
    trigger.current = null;
    announce("Verknüpfung wird gespeichert …");
    transition(async () => {
      try {
        const response = await fetch("/api/club-development/club-strategy/focus-targets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ targetId, clubStrategyId }),
        });
        if (!response.ok || (await response.json())?.ok !== true) throw new Error();
        announce("Ziel mit „" + destination.title + "“ verknüpft.");
        router.refresh();
      } catch {
        announce("Verknüpfung fehlgeschlagen. Bitte erneut versuchen.");
      } finally {
        saving.current = false;
      }
    });
  }

  return {
    editing, pending, message, close, assign,
    dismiss() {
      trigger.current = null;
      edit(null);
      drag(null);
    },
    open(id: string, button: HTMLButtonElement) {
      trigger.current = button;
      announce("");
      edit(editing === id ? null : id);
    },
    start(id: string, transfer: DataTransfer) {
      trigger.current = null;
      transfer.setData(dragType, id);
      transfer.effectAllowed = "link";
      edit(null);
      announce("");
      drag(id);
    },
    end: () => drag(null),
    destination: (id: string) => dragging && eligible(dragging, id)
      ? (transfer: DataTransfer) => {
          if (transfer.getData(dragType) === dragging) assign(dragging, id);
        }
      : undefined,
  };
}

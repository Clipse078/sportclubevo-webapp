"use client";

import { useCallback, useState } from "react";
import { BudgetLineQueue } from "@/lib/finance/budget/budget-line-queue";

// Mount once per editor version. Late completions update only the originating editor.
export function usePlanningLineSaves() {
  const [queue] = useState(() => new BudgetLineQueue());
  const [lineErrors, setLineErrors] = useState<Record<string, string>>({});
  const [dirtyAccountCount, setDirtyAccountCount] = useState(0);
  const [inFlightSaveCount, setInFlightSaveCount] = useState(0);
  const edit = useCallback((accountId: string) => {
    queue.edit(accountId);
    setDirtyAccountCount(queue.dirtyCount);
  }, [queue]);
  const save = useCallback((accountId: string, write: Parameters<BudgetLineQueue["save"]>[1], failure: string) => {
    const pending = queue.save(accountId, write, failure, result => {
      setDirtyAccountCount(queue.dirtyCount);
      setLineErrors(prev => {
        if (result.ok && !prev[accountId]) return prev;
        const next = { ...prev };
        if (result.ok) delete next[accountId];
        else next[accountId] = result.error;
        return next;
      });
    });
    if (pending) {
      setInFlightSaveCount(queue.pendingCount);
      void pending.then(() => setInFlightSaveCount(queue.pendingCount));
    }
  }, [queue]);
  const readyForApproval = useCallback(() => queue.readyForApproval(), [queue]);
  return { edit, save, readyForApproval, lineErrors, dirtyAccountCount, inFlightSaveCount };
}

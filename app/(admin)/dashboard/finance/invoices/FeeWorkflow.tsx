"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

// Coordinate only the explicit transition between two independently authorized
// workflows. Neither preview gets new data or authority through this context.
const FeeWorkflowContext = createContext<{ familyEntry: number; enterFamily: () => void }>({
  familyEntry: 0,
  enterFamily: () => undefined,
});

export function FeeWorkflow({ children }: { children: ReactNode }) {
  const [familyEntry, setFamilyEntry] = useState(0);
  const enterFamily = useCallback(() => setFamilyEntry(entry => entry + 1), []);
  const value = useMemo(() => ({ familyEntry, enterFamily }), [familyEntry, enterFamily]);
  return <FeeWorkflowContext.Provider value={value}>{children}</FeeWorkflowContext.Provider>;
}

export function useFeeWorkflow() {
  return useContext(FeeWorkflowContext);
}

import type { ReactNode } from "react";

type PlannerWeekContentRevealProps = {
  children: ReactNode;
};

export default function PlannerWeekContentReveal({ children }: PlannerWeekContentRevealProps) {
  return (
    <div className="space-y-2" data-testid="planning-hub-planner-ready">
      {children}
    </div>
  );
}

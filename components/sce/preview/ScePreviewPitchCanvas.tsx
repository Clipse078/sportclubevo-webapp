import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
type Props = {
  children: ReactNode;
  className?: string;
  testId?: string;
};

/** Preview routes only — use the same white surface as the club workspace. */
export function ScePreviewPitchCanvas({ children, className, testId }: Props) {
  return (
    <div
      className={cn("min-h-screen w-full min-w-0 bg-white text-[#18304A]", className)}
      data-sce-theme="white"
      data-testid={testId}
    >
      {children}
    </div>
  );
}

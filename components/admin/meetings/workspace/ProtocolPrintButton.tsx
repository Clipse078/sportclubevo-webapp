"use client";

import { Printer } from "lucide-react";

export default function ProtocolPrintButton() {
  return (
    <button type="button" onClick={() => window.print()}
      className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#934315] px-4 text-sm font-semibold text-white hover:bg-[#773611]">
      <Printer size={16} aria-hidden /> Drucken / PDF
    </button>
  );
}

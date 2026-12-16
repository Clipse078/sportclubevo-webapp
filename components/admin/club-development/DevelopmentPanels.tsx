"use client";

import dynamic from "next/dynamic";

const loading = () => <p role="status" className="min-h-[55vh] p-4 text-sm">Wird geladen …</p>;
export const Tasks = dynamic(() => import("./VorhabenAufgabenWorkspace"), { loading });
export const Planning = dynamic(() => import("./UmsetzungsplanungWorkspace"), { loading });
export const Priorities = dynamic(() => import("./InitiativeBacklogWorkspace"), { loading });

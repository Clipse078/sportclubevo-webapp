"use client";

import dynamic from "next/dynamic";

export function preparePhaseTasks() {
  // Start the chunk alongside the task request. Rendering handles import failures.
  void import("./VereinsentwicklungConnectedTaskTable").catch(() => undefined);
}

export default dynamic(() => import("./VereinsentwicklungConnectedTaskTable"), {
  loading: () => <p role="status">Aufgaben werden geladen …</p>,
});

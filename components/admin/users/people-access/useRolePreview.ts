"use client";

import { useEffect, useState } from "react";
import type { EffectiveAccessModuleGroup } from "@/lib/roles/effective-access-summary";

type Preview = {
  target: string;
  summaryGroups: EffectiveAccessModuleGroup[];
  permissionKeys: string[];
  roleNamesByKey: Record<string, readonly string[]>;
  error?: string;
};

const empty = { summaryGroups: [], permissionKeys: [], roleNamesByKey: {} };

// Key by the member as well as the roles. Two members can have identical
// assignments and different individual rights. Never mix their responses.
export function useRolePreview(user?: { userId: string; roles: readonly { id: string }[] }) {
  const [state, setState] = useState<Preview>();
  const [attempt, setAttempt] = useState(0);
  const body = user && JSON.stringify({ roleIds: user.roles.map(role => role.id) });
  const target = JSON.stringify([user?.userId, body, attempt]);
  if (state && state.target !== target) setState(undefined);

  useEffect(() => {
    if (!body) return;
    const controller = new AbortController();
    const { signal } = controller;
    void fetch("/api/tenant/effective-access/preview", {
      signal, method: "POST", body, headers: { "Content-Type": "application/json" }, cache: "no-store",
    }).then(async res => {
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (!Array.isArray(data?.summary) || !Array.isArray(data.permissionKeys) ||
          !data.permissionKeys.every((key: unknown) => typeof key === "string") ||
          !data.roleNamesByKey || typeof data.roleNamesByKey !== "object" ||
          !Object.values(data.roleNamesByKey).every(names => Array.isArray(names) &&
            names.every(name => typeof name === "string"))) throw new Error();
      if (!signal.aborted) setState({
        target, summaryGroups: data.summary,
        permissionKeys: data.permissionKeys, roleNamesByKey: data.roleNamesByKey,
      });
    }).catch(() => {
      if (!signal.aborted) setState({ ...empty, target, error: "Rollenübersicht konnte nicht geladen werden." });
    });
    return () => controller.abort();
  }, [target, body]);

  const current = state?.target === target ? state : undefined;
  return { ...(current ?? empty), ready: !!current && !current.error,
    error: current?.error, retry: () => setAttempt(value => value + 1) };
}

export function matchesText(value: string, query: string) {
  const fold = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss");
  const text = fold(value);
  return fold(query.trim()).split(/\s+/).every(part => text.includes(part));
}

type Access = {
  roles: readonly { id: string }[];
  scopedRoles?: readonly { id: string; orgUnitName: string }[] | null;
};

export function matchesAssignment(user: Access, role: string, scope: string) {
  if (role === "none") return !user.roles.length && !user.scopedRoles?.length &&
    matchesText("Kein Bereich zugewiesen", scope);
  if (role === "all" && !scope.trim()) return true;
  if (!user.roles.length && !user.scopedRoles?.length)
    return role === "all" && matchesText("Kein Bereich zugewiesen", scope);
  const hasRole = (item: { id: string }) => role === "all" || item.id === role;
  return (user.roles.some(hasRole) && matchesText("Gesamter Verein", scope)) ||
    !!user.scopedRoles?.some(item => hasRole(item) && matchesText(item.orgUnitName, scope));
}

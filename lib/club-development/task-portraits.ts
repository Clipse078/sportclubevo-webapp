type Assignment = {
  user: { firstName: string | null; lastName: string | null; person?: { tenantId: string; imageUrl: string | null } | null };
};

export function taskPortraits(rows: Assignment[], tenantId: string) {
  return rows.filter(({ user }) => [user.firstName, user.lastName].join(" ").trim())
    .map(({ user }) => user.person && user.person.tenantId === tenantId ? user.person.imageUrl : null);
}

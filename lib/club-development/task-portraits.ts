type Assignment = {
  user: { isActive: boolean; firstName: string | null; lastName: string | null; person?: { isActive: boolean; tenantId: string; imageUrl: string | null } | null };
};

export function taskPortraits(rows: Assignment[], tenantId: string) {
  return rows.filter(({ user }) => [user.firstName, user.lastName].join(" ").trim())
    .map(({ user }) => user.isActive && user.person?.isActive && user.person.tenantId === tenantId ? user.person.imageUrl : null);
}

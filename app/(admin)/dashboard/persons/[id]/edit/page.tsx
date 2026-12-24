import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/permissions/require-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getPersonByIdForTenant } from "@/lib/people/queries";
import { requireActiveTenantId } from "@/lib/tenants/active-tenant";
import PersonForm from "@/components/admin/persons/PersonForm";
import { PageShell } from "@/components/ui/page";

/** DS2-07A — PersonForm composes FormPagePattern + SceWorkspaceChrome (client boundary). */
type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ returnTo?: string }>;
};

export default async function EditPersonPage({ params, searchParams }: PageProps) {
  await requirePermission(PERMISSIONS.PEOPLE_MANAGE);
  const tenantId = await requireActiveTenantId();

  const { id } = await params;
  const { returnTo } = await searchParams;
  const person = await getPersonByIdForTenant(id, tenantId);
  if (!person) notFound();

  return (
    <PageShell fullWidth>
      <PersonForm
        mode="edit"
        personId={person.id}
        returnTo={returnTo ?? null}
        defaultValues={{
          firstName: person.firstName,
          lastName: person.lastName,
          displayName: person.displayName ?? "",
          email: person.email ?? "",
          phone: person.phone ?? "",
          dateOfBirth: person.dateOfBirth?.toISOString().slice(0, 10) ?? "",
          gender: person.gender,
          nationality: person.nationality,
          notes: person.notes ?? "",
          isActive: person.isActive,
          isPlayer: person.isPlayer,
          isTrainer: person.isTrainer,
          isFunctionary: person.isFunctionary,
          isVolunteer: person.isVolunteer,
          isReferee: person.isReferee,
          isSponsorContact: person.isSponsorContact,
          customFunctions: person.customFunctions,
        }}
      />
    </PageShell>
  );
}

import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/permissions/require-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";

export default async function DirectoryAlias() {
  await requirePermission(PERMISSIONS.PEOPLE_VIEW);
  redirect("/dashboard/persons?role=trainer_staff");
}

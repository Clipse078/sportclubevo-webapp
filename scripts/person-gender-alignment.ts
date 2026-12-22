import { createHash } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { filterTenantClubAdminDelegatablePermissionKeys, mergeTenantClubAdminAssignedPermissionKeys } from "@/lib/permissions/tenant-club-admin-permission-contract";
import { listTenantClubAdminRoleKeysForReconciliation } from "@/lib/permissions/tenant-club-admin-role-discovery";

/** Equivalent inventory of the exact reconciliation contract, without N×M
 * network calls or any unrelated permission/catalog writes. Scoped ops only. */
export async function verifyExistingClubAdminAlignment(prisma: PrismaClient):Promise<string> {
  const finance = [PERMISSIONS.FINANCE_PUBLICATION_VIEW, PERMISSIONS.FINANCE_REPORTING_SHARE,
    PERMISSIONS.FINANCE_REPORTING_PUBLISH, PERMISSIONS.FINANCE_REPORTING_DISTRIBUTE,
    PERMISSIONS.FINANCE_SHARE_MANAGE];
  const catalog = await prisma.permission.findMany({select:{key:true,scope:true,grantableByAdmin:true}});
  const known = new Set(catalog.map(row=>row.key));
  const expected = [...new Set([...mergeTenantClubAdminAssignedPermissionKeys(filterTenantClubAdminDelegatablePermissionKeys(catalog)), ...finance])];
  const absent = expected.filter(key=>!known.has(key)).length;
  const roleKeys = await listTenantClubAdminRoleKeysForReconciliation(prisma);
  const roles = await prisma.role.findMany({
    where:{key:{in:roleKeys}},
    select:{key:true,rolePermissions:{select:{permission:{select:{key:true}}}}},
  });
  let missing = 0;
  for(const role of roles){
    const held=new Set(role.rolePermissions.map(r=>r.permission.key));
    missing += expected.filter(key=>!held.has(key)).length;
  }
  console.log("[person-gender] Club-admin alignment: "+roles.length+" roles, "+expected.length+" expected keys, "+absent+" missing catalog keys, "+missing+" missing assignments.");
  if(absent||roles.length!==roleKeys.length)throw new Error("Permission inventory incomplete.");
  // Existing unrelated gaps are explicitly preserved, not remediated.
  const data={catalog:catalog.sort((a,b)=>a.key.localeCompare(b.key)),roles:roles.map(role=>({key:role.key,assigned:role.rolePermissions.map(r=>r.permission.key).sort()})).sort((a,b)=>a.key.localeCompare(b.key)),expected:expected.sort()};
  return createHash("sha256").update(JSON.stringify(data)).digest("hex");
}

import "server-only";

// Additional live filters for workflows requiring an explicit tenant-wide
// role. Keep the normal route/session and effective-permission gates. Individual
// ALLOW alone is not sufficient. Match the canonical resolver's DENY policy.
export function noTenantDenial(tenantId:string, keys:readonly string[]) {
  return {userPermissionOverrides:{none:{
    tenantId, effect:"DENY" as const,
    permission:{scope:"TENANT" as const,grantableByAdmin:true,key:{in:[...keys]}}
  }}};
}

export function tenantRoleGrant(tenantId:string,key:string){
  return {
    tenantId,orgUnitId:null,scopeMode:null,
    role:{tenantId,scope:"TENANT" as const,isArchived:false,isTemplate:false,
      rolePermissions:{some:{permission:{scope:"TENANT" as const,key}}}
    }
  };
}

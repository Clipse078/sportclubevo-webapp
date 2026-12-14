import { capacityPreview, ReadCapacityExceeded } from "./preview-capacity";
import { tenantReader } from "./tenant-reader";

// Only for tenant-wide DTOs. Never capture sessions, request filters or permissions.
export function sharedClubRead<T>(load: (tenantId: string) => Promise<T>) {
  const read = tenantReader<T>(async tenant => new Map([["club", await load(tenant)]]));
  return async (tenantId: string): Promise<T> => {
    if (!capacityPreview() || !tenantId) return load(tenantId);
    const result = await read(tenantId, "club");
    if (result == null) throw new ReadCapacityExceeded("Club read capacity exceeded");
    return structuredClone(result);
  };
}

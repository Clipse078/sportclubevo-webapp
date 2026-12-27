// Only one primary assignment contributes to team totals. A secondary
// assignment remains visible, but cannot inflate the club-wide total.
type Row = {ownershipConflict?:boolean;orgUnits: {orgUnitId:string;isPrimary:boolean}[]};
export type TeamCounts = {primary:number;secondary:number};
export function seasonSummary(activeUnits: string[], rows: Row[]) {
  const byUnit = new Map<string,TeamCounts>();
  for(const id of activeUnits) byUnit.set(id,{primary:0,secondary:0});
  let conflicts = 0;
  for(const row of rows) {
    const main = row.orgUnits.filter(link=>link.isPrimary);
    const owner = !row.ownershipConflict && main.length === 1 ? byUnit.get(main[0].orgUnitId) : undefined;
    if(!owner) {
      conflicts++;
      continue;
    }
    owner.primary++;
    const seen = new Set([main[0].orgUnitId]);
    for(const {orgUnitId} of row.orgUnits) {
      const group = byUnit.get(orgUnitId);
      if(group && !seen.has(orgUnitId)) group.secondary++;
      seen.add(orgUnitId);
    }
  }
  return {byUnit,conflicts,assigned:rows.length-conflicts};
}

export function seasonFor<T extends {id:string}>(seasons:T[],requested:unknown){
  return seasons.find(s=>s.id===requested)??seasons[0];
}

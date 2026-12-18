/** Neutral import entry points. Optional adapters are enabled explicitly by the
 * server's tenant integration configuration, never inferred from country.
 */
export type MemberImportSourceId="csv"|"clubcorner";
export function availableMemberImportSources(integrations:{clubcornerEnabled?:boolean}={}):readonly MemberImportSourceId[]{
 return integrations.clubcornerEnabled===true?["csv","clubcorner"]:["csv"];
}

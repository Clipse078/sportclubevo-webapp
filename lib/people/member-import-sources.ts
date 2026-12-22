/** Neutral import entry points. Optional adapters are enabled explicitly by the
 * server's tenant integration configuration, never inferred from country.
 */
export type MemberImportSourceId="csv"|"clubcorner";
export function availableMemberImportSources(integrations:{clubcornerEnabled?:boolean}={}):readonly MemberImportSourceId[]{
 return integrations.clubcornerEnabled===true?["csv","clubcorner"]:["csv"];
}

/** Accepted tenant CSVs are an authoritative member-directory contact source. */
export const MEMBER_CSV_SOURCE="CSV:MEMBER";
export const isMemberCsvContactSource=(source:string)=>source===MEMBER_CSV_SOURCE||source.startsWith("CLUBCORNER:")||source.startsWith("SFV:");

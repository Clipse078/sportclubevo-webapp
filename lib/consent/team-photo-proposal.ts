/** FC Allschwil editor proposal only. Never applied to a stored or signed wording. */
export const TEAM_PHOTO_NOTICE = "Teamfotos auf der Vereinswebsite: Teamfotos werden auf der Vereinswebsite veröffentlicht. Liegt für eine abgebildete Spielerin oder einen abgebildeten Spieler keine gültige Einwilligung vor (keine Rückmeldung, Ablehnung oder Widerruf), wird das Gesicht vor der Veröffentlichung so verpixelt, dass die Person nicht erkennbar ist. Bleibt eine Person trotz Verpixelung oder aufgrund anderer Bildmerkmale erkennbar, wird das Foto nicht veröffentlicht.";
export function isClubTeamPhotoProposal(tenantKey:string):boolean {
 return tenantKey.toLowerCase().replaceAll("-","")==="fcallschwil";
}
export function proposeTeamPhotoIntroduction(introduction:string):string {
 // Existing bespoke policy blocks need manual review; never append a competing clause.
 if(introduction.includes("Teamfotos auf der Vereinswebsite:"))return introduction;
 const neutral=introduction.replace("die mich oder mein Kind zeigen","die die oben genannte Person zeigen").replace("auf denen ich beziehungsweise mein Kind erkennbar bin","auf denen die oben genannte Person erkennbar ist");
 const boundary=neutral.indexOf("\n\n");
 return boundary<0?neutral+"\n\n"+TEAM_PHOTO_NOTICE:neutral.slice(0,boundary)+"\n\n"+TEAM_PHOTO_NOTICE+neutral.slice(boundary);
}

import {createClubImageTemplate} from "./club-image-template";
import {createConsentTemplateVersion,verifyConsentTemplateVersion} from "./template-version";
import {authorityPolicyHash,readAuthorityPolicyWording} from "./authority-policy";

export type MemberTemplateFields={
 subject:string;body:string;title:string;introduction:string;controller:string;
 privacyNotice:string;withdrawalInstructions:string;guardianDeclaration:string;selfDeclaration:string;
};
const publication="Die Veröffentlichungen auf unserer Website und unseren Social-Media-Kanälen sind öffentlich zugänglich.";
type Stored={id:string;wordingJson:unknown;wordingHash:string};
export function templateFields(tenant:{id:string;name:string},template:Stored|null,authority:Stored|null):MemberTemplateFields{
 const policy=authority?readAuthorityPolicyWording(authority.wordingJson):null;
 if(authority&&authorityPolicyHash(policy)!==authority.wordingHash)throw Error("Policy mismatch");
 const base=template?verifyConsentTemplateVersion({tenantId:tenant.id,versionId:template.id},{tenantId:tenant.id,versionId:template.id,wordingHash:template.wordingHash,wording:template.wordingJson}).wording:
  createClubImageTemplate({tenantId:tenant.id,versionId:"preview"},{clubName:tenant.name,controller:tenant.name,privacyNotice:publication,withdrawalInstructions:"Sie können Ihre Einwilligung jederzeit mit Wirkung für die Zukunft ändern oder widerrufen. Wenden Sie sich dazu an den Verein und nennen Sie die betroffene Person. Bereits verteilte Drucksachen können nicht zurückgerufen werden.",officialChannels:"Vereinswebsite, offizielle Social-Media-Konten und gedruckte Vereinspublikationen"}).wording;
 if(base.choiceMode!=="CLUB_MEDIA")throw Error("Unsupported template");
 const legacy=!base.invitation;
 return {
 subject:base.invitation?.subject??"Medienfreigabe – "+tenant.name,
 body:base.invitation?.body??"Guten Tag\n\nBitte teilen Sie uns mit, ob wir Bilder und Videos von Ihnen oder Ihrem Kind auf unserer Website, in sozialen Medien und in gedruckten Vereinspublikationen verwenden dürfen. Bitte bestätigen Sie dazu Ihre E-Mail-Adresse und wählen Sie Ja oder Nein.\n\nVielen Dank und sportliche Grüsse\n"+tenant.name,
 title:base.title,introduction:base.introduction,controller:base.controller,
 privacyNotice:legacy?base.privacyNotice.replace("Website und soziale Medien sind öffentlich. Dritte können Beiträge kopieren oder weiterverbreiten.",publication):base.privacyNotice,
 withdrawalInstructions:legacy?base.withdrawalInstructions.replace("Sie können die Freigabe jederzeit für die Zukunft widerrufen. Schreiben Sie dazu an","Sie können Ihre Einwilligung jederzeit mit Wirkung für die Zukunft ändern oder widerrufen. Wenden Sie sich dazu an").replace("Bereits verteilte Drucksachen können wir nicht zurückholen.","Bereits verteilte Drucksachen können nicht zurückgerufen werden."):base.withdrawalInstructions,
 guardianDeclaration:policy?.guardianDeclaration??"Ich bin berechtigt, für das angezeigte Kind zu entscheiden. Ich habe seinen Willen berücksichtigt und werde einen Einwand angeben.",
 selfDeclaration:policy?.selfDeclaration??"Ich entscheide für mich selbst."};
}
export function buildMemberDraft(tenant:{id:string;name:string},versionId:string,fields:MemberTemplateFields,priorPolicy?:unknown){
 const scope={tenantId:tenant.id,versionId};
 const base=createClubImageTemplate(scope,{clubName:tenant.name,controller:fields.controller,privacyNotice:fields.privacyNotice,withdrawalInstructions:fields.withdrawalInstructions,officialChannels:"Vereinskommunikation"});
 const media=createConsentTemplateVersion(scope,{...base.wording,title:fields.title,introduction:fields.introduction,invitation:{subject:fields.subject,body:fields.body}});
 const previous=priorPolicy?readAuthorityPolicyWording(priorPolicy):null;
 const policy=readAuthorityPolicyWording({locale:"de-CH",title:"Berechtigung zur Medienfreigabe",
 emailNotice:"Der Bestätigungscode prüft den Zugriff auf Ihre E-Mail-Adresse. Bitte geben Sie ihn nicht weiter.",
 intentDeclaration:"Ich bestätige, dass meine Angaben richtig sind. Über die Veröffentlichung entscheide ich im nächsten Schritt.",
 reviewNotice:"Bei einem Einwand oder ungeklärter Vertretung prüft der Verein den Fall. Bis zur Klärung gilt keine Freigabe.",
 allowSelfDeclarations:true,allowGuardianDeclarations:true,...previous,
 privacyNotice:fields.privacyNotice,guardianDeclaration:fields.guardianDeclaration,selfDeclaration:fields.selfDeclaration});
 return {media,policy,policyHash:authorityPolicyHash(policy)};
}

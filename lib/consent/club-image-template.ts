import {CONSENT_CATEGORIES,CONSENT_CATEGORY_LABELS} from "./categories";
import {createConsentTemplateVersion} from "./template-version";
export function createClubImageTemplate(scope:{tenantId:string;versionId:string},config:{clubName:string;controller:string;privacyNotice:string;withdrawalInstructions:string;officialChannels:string}){
 for(const text of Object.values(config))if(typeof text!=="string"||!text.trim())throw Error("Club image policy configuration missing");
 return createConsentTemplateVersion(scope,{
 choiceMode:"CLUB_MEDIA",locale:"de-CH",title:"Medienfreigabe",
 introduction:`Der ${config.clubName} darf Bilder und Videos, auf denen ich beziehungsweise mein Kind erkennbar bin, für seine eigene Vereinskommunikation verwenden und veröffentlichen: auf den offiziellen Vereinswebsites, auf den offiziellen Social-Media-Konten und in gedruckten Vereinspublikationen. Dies umfasst insbesondere Teamfotos und Berichte über Trainings, Spiele und Vereinsanlässe. Eine Nutzung für Werbung Dritter oder eine Weitergabe an Sponsoren ist nicht eingeschlossen.\n\nOffizielle Kanäle: ${config.officialChannels}\n\nDie Entscheidung ist freiwillig und hat keinen Einfluss auf Mitgliedschaft, Training oder Spiele. Bei Einzelbildern erhalten Betroffene vor der Veröffentlichung die Möglichkeit, Bild und vorgesehenen Kontext einzusehen. Bei bekannten Einwänden oder ungeklärter Vertretung erfolgt keine Veröffentlichung auf Grundlage dieser Freigabe.`,
 controller:config.controller,privacyNotice:config.privacyNotice,withdrawalInstructions:config.withdrawalInstructions,
 purposes:CONSENT_CATEGORIES.map(category=>({category,label:CONSENT_CATEGORY_LABELS[category],description:["NAME_PUBLICATION","INTERNAL_PUBLICATIONS","SPONSOR_ADVERTISING"].includes(category)?"Nicht Bestandteil dieser Medienfreigabe.":"Bilder und Videos für die eigene Vereinskommunikation gemäss dem angezeigten Text."}))
 });
}

import {redirect} from "next/navigation";

export const requestNotices={
  inactive:"Das einreichende Konto ist nicht mehr berechtigt. Eine Genehmigung ist gesperrt.",
  confirmation:"Bitte alle Pflichtfelder ausfüllen und die Angaben bestätigen.",
  batch:"Formulare zugewiesen. Jede Person hat einen eigenen privaten Entwurf. Kein Versand.",
  assigned:"Formular zugewiesen. Der Entwurf ist nur für die zuständige Person sichtbar.",
  unchanged:"Keine Änderungen. Die bisherige Version bleibt bestehen.",
  template:"Bitte eindeutige Feldnamen, Pflichtfelder und Auswahloptionen prüfen.",
  invalid:"Bitte Pflichtfelder und Zuständigkeit prüfen.",stale:"Antrag oder Bestand inzwischen geändert. Bitte erneut prüfen.",
  stock:"Artikel, Team, Saison, verantwortliche Person, verfügbare Menge oder Rückgabefrist prüfen. Es wurde nichts gebucht.",
  decision:"Unabhängige Freigabeperson und Begründung prüfen."
};
export const inventoryNotices={
  orderRule:"Bitte Trainerkatalog und Bestelllimit prüfen. Es wurde nichts geändert.",orderRuleSaved:"Bestellregel gespeichert.",
  tracking:"Bestandsart und Menge prüfen. Die Bestandsart bestehender Artikel bleibt unverändert.",serial:"Seriennummer bereits vergeben.",
  barcode:"Barcode ungültig oder bereits vergeben.",kit:"Kit-Ziel, Artikel und Saison prüfen.",kitSaved:"Kit-Ziel gespeichert.",
  batch:"Sammelbuchung vollständig gespeichert.",
  stale:"Bestand inzwischen geändert. Bitte erneut prüfen.",invalid:"Bitte Eingaben prüfen.",
  holder:"Bitte eine berechtigte Person oder ein Team auswählen.",open:"Zuerst Ausleihen, Reservierungen und Reparaturen abschliessen.",
  reason:"Bitte den Grund für diese Bewegung erfassen.",
  stock:"Menge, Bestand und Rückgabedatum prüfen."
};

export type OperationFailure = {message:string; stale:boolean};

// The mode controls presentation only. Neither the message nor the redirect
// destination is taken from client text.
export function operationFailure<T extends Record<string,string>>(
  data:FormData, notices:T, code:keyof T & string, destination:string,
):OperationFailure {
  if(data.get("_inline")!=="yes")redirect(destination);
  return {message:notices[code],stale:code==="stale"};
}

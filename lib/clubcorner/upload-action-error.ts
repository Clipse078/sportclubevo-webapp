export function clubcornerActionError(error:unknown){
  const message=error instanceof Error?error.message:"";
  if(message==="Invalid Clubcorner source reference")return {ok:false as const,message:"PersonID und Passnummer prüfen. Maximal 200 Zeichen und keine Steuerzeichen verwenden.",resetConfirmation:true as const};
  if(message==="Invalid Clubcorner hold review")return {ok:false as const,message:"Die Auswahl zum Zurückstellen ist nicht mehr gültig. Bitte erneut prüfen.",resetConfirmation:true as const};
  if(["Invalid Clubcorner team choices","Duplicate Clubcorner team choice","Stale Clubcorner team choice"].includes(message))return {ok:false as const,message:"Die Teamzuordnungen sind nicht mehr gültig. Bitte erneut prüfen und zuordnen.",resetChoices:true as const};
  if(message==="Invalid Clubcorner role choices")return {ok:false as const,message:"Die Funktionszuordnungen sind nicht mehr gültig. Bitte Organisation und Funktionen erneut prüfen.",resetChoices:true as const};
  if(message==="Invalid Clubcorner detail choices")return {ok:false as const,message:"Die Mitgliedschafts- oder Kontaktzuordnungen sind nicht mehr gültig. Bitte Auswahl und Eintrittsdatum prüfen.",resetChoices:true as const};
  if(["Stale graph review","Invalid Clubcorner confirmation"].includes(message))return {ok:false as const,message:"Die Prüfung ist nicht mehr aktuell. Bitte erneut prüfen und bestätigen.",resetConfirmation:true as const};
  if(message==="Clubcorner execution unavailable")return {ok:false as const,message:"Die Übernahme ist für diese Umgebung noch nicht freigegeben.",resetConfirmation:true as const};
  if(message==="Clubcorner source approval mismatch")return {ok:false as const,message:"Diese Dateien sind noch nicht für die Übernahme freigegeben. Bitte die freigegebenen Originalexporte auswählen oder die Quellenfreigabe erneuern.",resetConfirmation:true as const};
  if(message==="Unresolved Clubcorner review")return {ok:false as const,message:"Es sind noch Zuordnungen offen. Bitte die Vorschau erneut prüfen.",resetConfirmation:true as const};
  if(message==="Invalid import contact data"||message==="Invalid import contact mode")return {ok:false as const,message:"Kontakt- oder Adressdaten sind nicht gültig. Bitte Originaldaten und Kontaktoption prüfen.",resetConfirmation:true as const};
  if(message==="Clubcorner access denied")return {ok:false as const,message:"Keine Berechtigung für diese Vereinsdaten. Bitte Verein und Zugriffsrechte prüfen."};
  if(message==="SFV configuration required")return {ok:false as const,message:"Für diesen Verein muss zuerst die SFV-Anbindung eingerichtet werden."};
  if(message==="Invalid Clubcorner upload size")return {ok:false as const,message:"Zwei CSV-Dateien mit zusammen höchstens 750 KB auswählen."};
  if(/CSV|Clubcorner export layout|PersonID|pass number|membership flag|record count/.test(message))return {ok:false as const,message:"Die Dateien entsprechen nicht den erwarteten Clubcorner-Exporten. Mitgliederverzeichnis und Spielerexport mit unveränderten Spalten auswählen."};
  return {ok:false as const,message:"Die Prüfung ist momentan nicht verfügbar. Bitte erneut versuchen."};
}

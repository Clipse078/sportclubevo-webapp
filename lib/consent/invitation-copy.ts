export function invitationCopy(copy:{subject:string;body:string},link:string,expiry:string,reminder:boolean){
 const subject=(reminder?"Erinnerung – ":"")+copy.subject;
 const text=(reminder?"Erinnerung an Ihre noch offene Medienfreigabe.\n\n":"")+copy.body+
  "\n\nPersönlicher Link zur Datenschutzerklärung:\n"+link+
  "\n\nGültig bis "+expiry+" (UTC). Bitte leiten Sie diesen Link nicht weiter. Sie benötigen kein SCE-Konto. Öffnen Sie den Link erneut, um Ihre Entscheidung während der Gültigkeit zu ändern oder zu widerrufen. Nach Ablauf wenden Sie sich bitte an den Verein. Die Entscheidung ist freiwillig.";
 return {subject,text};
}

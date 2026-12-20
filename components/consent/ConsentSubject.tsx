import {PersonAvatar} from "@/components/shared/PersonAvatar";
import s from "./ConsentForm.module.css";

type PersonLabel={name:string;imageUrl?:string|null};

export function ConsentSubject({subject,responder}:{subject:PersonLabel;responder:PersonLabel}){
 return <div className={s.subjectPanel}>
  <div className={s.identity} role="group" aria-label="Betroffene Person">
   <span className={s.subjectPortrait} aria-hidden="true"><PersonAvatar name={subject.name} imageUrl={subject.imageUrl} size={64}/></span>
   <div><span>Diese Erklärung gilt für</span><strong>{subject.name}</strong></div>
  </div>
  <div className={s.responder}>Antwortende Person: <strong>{responder.name}</strong></div>
 </div>;
}

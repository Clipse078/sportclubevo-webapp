export const states = { new: "Neu", active: "In Bearbeitung", closed: "Abgeschlossen", archived: "Archiviert" };
export type Measure = { title: string; due: string; done: boolean; responsible?:string; feedback?:{author:string;result:string}; changes?:string };
export type Report = {
  title: string; category: string; occurred: string; facts: string; due: string;
  creator: string; owner: string; readers: string[]; measures: Measure[];
  state: keyof typeof states; sample?: boolean; urgent?: boolean;
};
export type Summary = Omit<Report, "facts" | "creator" | "readers" | "measures"> & { id: string; pending: number; mine?:number; awaiting?:number; nextDue?:string };
export type Reviewer = { id: string; name: string };

// Disambiguate same-name accounts using only the already authorised roster.
// Never query contact details or place an email address in a case label.
export function reviewerLabels(accounts:Reviewer[]) {
  const rows=accounts.map(({id,name})=>({
    id,name:name.normalize("NFC").trim().replace(/\s+/g," ")
  }));
  const key=(name:string)=>name.toLocaleLowerCase("de");
  const groups=new Map<string,string[]>();
  const suffix=(id:string)=>/^[a-zA-Z0-9_-]{9,120}$/.test(id)?id.slice(-6):"";
  const counts=new Map<string,number>();
  for(const {name,id} of rows){
    const group=groups.get(key(name))??[];
    group.push(id);
    groups.set(key(name),group);
    counts.set(suffix(id),(counts.get(suffix(id))??0)+1);
  }
  const order=new Map<string,number>();
  for(const group of groups.values())group.sort().forEach((id,i)=>order.set(id,i+1));
  return rows.map(({id,name})=>{
    const peers=groups.get(key(name))!;
    if(name&&peers.length===1)return {id,name};
    const tag=suffix(id);
    const label=tag&&counts.get(tag)===1?tag:String(order.get(id));
    return {id,name:(name?name+" · ":"")+"Konto "+label};
  });
}
export type Entry = { revision: number; action: string; actor: string; detail: string; changed: string };
export type Ticket = { id: string; revision: number; body: Report; history: Entry[] };
export class Invalid extends Error {}
export function openCase(state: Report["state"]) {
  return state === "new" || state === "active";
}
export function deadline(body: Report) {
  if (!openCase(body.state)) return "";
  return [body.due, ...body.measures.filter(m => !m.done).map(m => m.due)].filter(Boolean).sort()[0] || "";
}
export function canRead(body: Report, actor: string, eligible: string[]) {
  return eligible.includes(actor) && body.readers.includes(actor);
}

// Additional case members can record observations. Decisions remain with the
// creator and assigned lead. Only the creator can change the list of readers.
export function canManage(body:Report, actor:string) {
  return body.readers.includes(actor) && (body.creator===actor || body.owner===actor);
}

export function upcoming(due:string,today:string) {
  const days=(Date.parse(due)-Date.parse(today))/86400000;
  return days>=0 && days<7;
}

// A case can be overdue and still have a different open deadline this week.
export function agendaDate(row:Pick<Summary,"due"|"nextDue"|"state">,today:string) {
  if(!openCase(row.state))return "";
  const next=row.nextDue??row.due;
  return upcoming(next,today)?next:"";
}

export function revise(previous: Report | null, data: FormData, actor: string, eligible: string[], today: string) {
  if (!eligible.includes(actor) || (previous && !canRead(previous, actor, eligible))) throw new Invalid("Kein Zugriff.");
  function field(key: string, max: number, optional = false) {
    const raw = data.get(key) ?? "";
    if (data.getAll(key).length>1 || typeof raw !== "string" || raw.includes("\0") || raw.trim().length > max || (!optional && !raw.trim()))
      throw new Invalid("Bitte Pflichtfelder und Textlängen prüfen.");
    return raw.trim();
  }
  function date(key: string, optional = false) {
    const s = field(key, 10, optional);
    if (!s && optional) return "";
    const d = new Date(s + "T00:00:00Z");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !Number.isFinite(+d) || d.toISOString().slice(0,10) !== s)
      throw new Invalid("Bitte ein gültiges Datum eingeben.");
    return s;
  }
  const action = field("action", 20);
  const body: Report = previous ? structuredClone(previous) : {
    state: "new", creator: actor, owner: actor, readers: [actor], measures: [],
    title: "", category: "", due: "", facts: "", occurred: ""
  };
  function responsible() {
    const id=field("responsible",120,true);
    if(id && (!body.readers.includes(id)||!eligible.includes(id)))
      throw new Invalid("Nur aktive Personen aus dem Fallteam wählen.");
    return id;
  }
  const save = (label: string, detail = "") => ({ body, label, detail });
  if (!previous && action !== "create") throw new Invalid("Fall fehlt.");
  if (previous && !canManage(previous,actor) && action!=="note" && action!=="sendResult")
    throw new Invalid("Änderungen sind der Fallleitung und der erfassenden Person vorbehalten.");
  if ((action==="restrict" || action==="revoke") && !openCase(body.state)) {
    if(body.creator!==actor || body.readers.length<2) throw new Invalid("Zugriff prüfen.");
    if(action==="revoke"){
      // Subtract only from the latest ACL, even if the account is now
      // inactive. Reject replacement grants and leadership changes.
      const reader=field("reader",120);
      if(reader===actor || !body.readers.includes(reader) || data.has("owner") || data.has("committee"))
        throw new Invalid("Zugriff prüfen.");
      body.readers=body.readers.filter(id=>id!==reader);
      if(reader===body.owner)body.owner=actor;
      return save("Fallzugriff entzogen",field("reason",500));
    }
    if(data.has("reader"))throw new Invalid("Zugriff prüfen.");
    body.owner=actor;
    body.readers=[actor];
    return save("Zugriff auf erfassende Person begrenzt",field("reason",500));
  }
  if (action === "reopen" && (body.state === "closed" || body.state === "archived")) {
    body.state = "active";
    body.due = date("due", true);
    if (body.due && body.due < body.occurred) throw new Invalid("Wiedervorlage prüfen.");
    return save("Wiedereröffnet", field("reason", 1500));
  }
  if (action === "archive" && body.state === "closed") {
    body.state = "archived";
    return save("Archiviert");
  }
  if (!openCase(body.state)) throw new Invalid("Dieser Fall ist abgeschlossen.");
  switch (action) {
    case "create":
    case "edit": {
      if ((action === "create") === Boolean(previous)) throw new Invalid("Ungültige Änderung.");
      body.title = field("title", 110);
      body.category = field("category", 50);
      body.occurred = date("occurred");
      body.facts = field("facts", 4000);
      body.due = date("due", true);
      if (body.occurred > today || (body.due && body.due < body.occurred) || body.measures.some(m => m.due < body.occurred))
        throw new Invalid("Vorfallsdatum und Wiedervorlage prüfen.");
      if(!previous) return save("Vertraulich erfasst");
      const changed=[
        body.title!==previous.title && "Kurztitel",
        body.category!==previous.category && "Kategorie",
        body.occurred!==previous.occurred && "Vorfallsdatum",
        body.facts!==previous.facts && "Sachverhalt",
        body.due!==previous.due && "Wiedervorlage"
      ].filter(Boolean);
      if(!changed.length) throw new Invalid("Keine Änderungen.");
      return save("Falldaten bearbeitet",changed.join(" · "));
    }
    case "triage": {
      const priority = field("priority", 8);
      if(priority!=="normal" && priority!=="urgent")throw new Invalid("Priorität prüfen.");
      body.urgent = priority === "urgent";
      body.due = date("due",true);
      if(body.due && body.due<body.occurred)throw new Invalid("Wiedervorlage prüfen.");
      body.state = "active";
      return save("Eingestuft · "+(body.urgent?"Dringend":"Normal"), "Wiedervorlage · "+(body.due || "keine")+" · "+field("reason", 1500));
    }
    case "start":
      if (body.state !== "new") throw new Invalid("Bereits in Bearbeitung.");
      body.state = "active";
      return save("Bearbeitung begonnen");
    case "assign": {
      if (body.creator !== actor) throw new Invalid("Nur die erfassende Person darf Zugriff vergeben.");
      const owner = field("owner", 120);
      const readers = owner===actor?[actor]:[actor,owner];
      for(const member of data.getAll("committee")){
        if(typeof member!=="string" || readers.includes(member) || !eligible.includes(member))
          throw new Invalid("Fallteam prüfen.");
        readers.push(member);
      }
      if(!eligible.includes(owner)) throw new Invalid("Zuständigkeit prüfen.");
      if(owner===body.owner && readers.length===body.readers.length && readers.every(id=>body.readers.includes(id)))
        throw new Invalid("Keine Änderungen.");
      body.owner = owner;
      body.readers = readers;
      // Removing access also clears any unfinished delegation. Completed
      // entries retain their historical assignment and never grant access.
      for(const task of body.measures) {
        if(!task.done && task.responsible && !readers.includes(task.responsible)) {
          delete task.responsible;
          // Preserve the original observation only in the private timeline.
          delete task.feedback;
          delete task.changes;
        }
      }
      body.state = "active";
      return save("Fallteam und Zuständigkeit aktualisiert");
    }
    case "followup": {
      if(!body.due)throw new Invalid("Keine Wiedervorlage offen.");
      const next=date("next",true);
      if(next && next<=today)throw new Invalid("Bitte ein künftiges Datum wählen.");
      const old=body.due;
      body.due=next;
      body.state="active";
      return save("Wiedervorlage erledigt",old+(next?" → "+next:"")+" · "+field("reason",1500));
    }
    case "note": return save("Aktennotiz", field("reason", 1500));
    case "add": {
      const measure:Measure = { title: field("measure", 180), due: date("deadline"), done: false };
      const person=responsible();
      if(person)measure.responsible=person;
      if (measure.due < body.occurred) throw new Invalid("Frist liegt vor dem Vorfall.");
      body.measures.push(measure);
      body.state = "active";
      return save("Massnahme vereinbart", measure.title+" · Frist "+measure.due);
    }
    case "sendResult":
    case "reviseResult":
    case "delegate":
    case "reschedule":
    case "complete": {
      const index = field("index", 8);
      if (!/^\d+$/.test(index)) throw new Invalid("Massnahme prüfen.");
      const item = body.measures[Number(index)];
      if (!item || item.done) throw new Invalid("Massnahme prüfen.");
      if(action==="sendResult"){
        // This is an observation by the named case member, never a decision.
        if(item.responsible!==actor || canManage(body,actor) || item.feedback)
          throw new Invalid("Zuständigkeit und Rückmeldung prüfen.");
        const result=field("result",1000);
        delete item.changes;
        item.feedback={author:actor,result};
        return save("Ergebnis gemeldet",item.title+" · "+result);
      }
      if(action==="reviseResult"){
        if(!item.feedback)throw new Invalid("Keine Rückmeldung offen.");
        const reason=field("reason",500);
        delete item.feedback;
        item.changes=reason;
        return save("Ergänzung angefordert",item.title+" · "+reason);
      }
      if(action==="delegate"){
        if(item.feedback)throw new Invalid("Bitte zuerst die Rückmeldung prüfen.");
        const person=responsible();
        if((item.responsible??"")===person)throw new Invalid("Andere Zuständigkeit wählen.");
        delete item.changes;
        if(person)item.responsible=person;
        else delete item.responsible;
        return save("Zuständigkeit geändert", item.title+" · "+field("reason",500));
      }
      if(action==="reschedule"){
        const due=date("deadline");
        if(due<body.occurred || due===item.due)throw new Invalid("Neue Frist prüfen.");
        const old=item.due;
        item.due=due;
        return save("Frist angepasst", item.title+" · "+old+" → "+due+" · "+field("reason",1500));
      }
      if(item.feedback) {
        if(field("result",1000,true))throw new Invalid("Die Rückmeldung kann nicht überschrieben werden.");
        delete item.feedback;
        item.done=true;
        return save("Ergebnis bestätigt und Massnahme erledigt",item.title);
      }
      delete item.changes;
      item.done = true;
      const result=field("result",1000,true);
      return save("Massnahme erledigt", item.title+(result?" · "+result:""));
    }
    case "close":
      if (body.measures.some(m => !m.done)) throw new Invalid("Bitte offene Massnahmen zuerst abschliessen.");
      body.state = "closed";
      body.due = "";
      return save("Abgeschlossen", field("reason", 1500));
    default: throw new Invalid("Unbekannte Aktion.");
  }
}

export const standardCategories = ["Fairplay", "Material", "Sicherheit", "Verhalten"];
export function categoriesFromText(value: unknown) {
  if(typeof value !== "string" || value.length>1800)throw new Invalid("Kategorien prüfen.");
  const labels = value.split(/\r?\n/).map(v=>v.trim().normalize("NFC")).filter(Boolean);
  if(!labels.length || labels.length>30 || labels.some(label=>label.length>50 || /[\u0000-\u001f]/.test(label)))
    throw new Invalid("1 bis 30 Kategorien mit je maximal 50 Zeichen eingeben.");
  if(new Set(labels.map(v=>v.toLocaleLowerCase("de"))).size!==labels.length)
    throw new Invalid("Jede Kategorie nur einmal angeben.");
  return labels;
}

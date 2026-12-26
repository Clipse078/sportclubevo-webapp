/** Ephemeral server-side accumulator. Return counts only to the browser. */
export function audienceCount() {
  const recipients=new Set<string>();
  const guardians=new Set<string>();
  return {
    add(id:string,guardian:boolean){
      if(!id.trim())return;
      recipients.add(id);
      if(guardian)guardians.add(id);
    },
    keys(){return Array.from(recipients)},
    summary(active:string[]){
      const allowed=new Set(active);
      let total=0,viaGuardian=0;
      for(const id of recipients){
        if(!allowed.has(id))continue;
        total++;
        if(guardians.has(id))viaGuardian++;
      }
      return {total,viaGuardian};
    }
  }
}

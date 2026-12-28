export const events = [
  { id: 'a', team: 'F2', title: 'Hallentraining', time: 'Di, 5. Januar 2027 · 17.00–18.15', place: 'Sporthalle · Eingang West' },
  { id: 'b', team: 'E1', title: 'Teamtraining', time: 'Mi, 6. Januar 2027 · 18.00–19.30', place: 'Sporthalle · Feld 2' },
  { id: 'c', team: 'F2', title: 'Hallenturnier', time: 'Sa, 9. Januar 2027 · 09.00–12.00', place: 'Treffpunkt 08.30 · Haupteingang' }
];

export const options = ['Dabei', 'Abwesend', 'Offen'];

export function schedule(team, answers) {
  return events.filter(e => team === 'Alle' || e.team === team)
    .map(e => ({ ...e, status: answers[e.id] ?? 'Offen' }));
}

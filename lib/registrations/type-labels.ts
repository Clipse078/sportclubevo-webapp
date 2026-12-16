import type { RegistrationType } from "@prisma/client";

export const registrationTypeLabels: Record<RegistrationType, string> = {
  PROBETRAINING: "Probetraining",
  SPIELERANMELDUNG: "Spieler",
  TRAINERANMELDUNG: "Trainer",
  SPONSORANFRAGE: "Sponsor",
  KONTAKTANFRAGE: "Kontakt",
  FUSSBALLSCHULE: "Fussballschule",
  MITGLIEDSCHAFT: "Mitgliedschaft",
  FREIWILLIGENMELDUNG: "Freiwillige",
  SCHIEDSRICHTERANMELDUNG: "Schiedsrichter",
  CAMP_ANMELDUNG: "Camp",
  VERANSTALTUNGSANMELDUNG: "Veranstaltung",
  OTHER: "Andere",
};

export const registrationTypeOptions = Object.entries(registrationTypeLabels)
  .map(([value, label]) => ({ value, label }));

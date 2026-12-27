import { validateCommunicationAudienceSpec } from "@/lib/communication/platform/audience/zielgruppe-validation";
import {
  zielgruppeDefinitionIsEmpty,
  type ZielgruppeEditorDefinition,
} from "@/lib/communication/zielgruppen/editor-model";
import { editorDefinitionToAudienceSpec } from "@/lib/communication/zielgruppen/rule-mapper";

const MAX_NAME_LENGTH = 120;
const MAX_DESCRIPTION_LENGTH = 2000;

export function validateZielgruppeName(name: string): string | null {
  if (typeof name !== "string") return "Name ist erforderlich.";
  const trimmed = name.trim();
  if (!trimmed) return "Name ist erforderlich.";
  if (trimmed.length > MAX_NAME_LENGTH) {
    return `Name darf höchstens ${MAX_NAME_LENGTH} Zeichen haben.`;
  }
  return null;
}

export function validateZielgruppeDescription(description: string | null | undefined): string | null {
  if (description == null || description === "") return null;
  if (typeof description !== "string") return "Beschreibung prüfen.";
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    return `Beschreibung darf höchstens ${MAX_DESCRIPTION_LENGTH} Zeichen haben.`;
  }
  return null;
}

/** Runtime validation before any tenant selector query. */
export function validateZielgruppeEditorShape(definition: unknown): string | null {
  if (!definition || typeof definition !== "object" || Array.isArray(definition)) return "Ungültige Zieldefinition.";
  const fields=definition as Record<string,unknown>;
  if (typeof fields.wholeOrganisation!=="boolean" || (fields.compositionMode!=="UNION" && fields.compositionMode!=="INTERSECTION")) return "Ungültige Zieldefinition.";
  for (const key of ["orgUnitIds","teamIds","roleIds","includePersonIds","includeExternalContactIds",
    "excludePersonIds","excludeExternalContactIds","excludeOrgUnitIds","excludeTeamIds","excludeRoleIds"]) {
    const ids=fields[key];
    if (!Array.isArray(ids) || ids.length>500 || ids.some(id=>typeof id!=="string" || !id || id.length>200 || id.trim()!==id) || new Set(ids).size!==ids.length) return "Ungültige Zieldefinition.";
  }
  return null;
}

export function validateZielgruppeEditorDefinition(
  definition: ZielgruppeEditorDefinition,
  roleKeys: string[],
): string | null {
  const shapeError=validateZielgruppeEditorShape(definition);
  if (shapeError) return shapeError;
  if (zielgruppeDefinitionIsEmpty(definition)) {
    return "Bitte mindestens ein Zielkriterium wählen oder «Ganze Organisation» aktivieren.";
  }

  const overlap = definition.includePersonIds.filter((id) =>
    definition.excludePersonIds.includes(id),
  );
  if (overlap.length > 0) {
    return "Eine Person kann nicht gleichzeitig eingeschlossen und ausgeschlossen werden.";
  }

  const externalOverlap = definition.includeExternalContactIds.filter((id) =>
    definition.excludeExternalContactIds.includes(id),
  );
  if (externalOverlap.length > 0) {
    return "Ein externer Kontakt kann nicht gleichzeitig eingeschlossen und ausgeschlossen werden.";
  }

  const audience = editorDefinitionToAudienceSpec(definition, roleKeys);
  return validateCommunicationAudienceSpec(audience);
}

import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import type { SceIconRegistryName } from "@/components/design-system/icons/registry";
import type { SceIconSize } from "@/components/design-system/icons/SceIcon.types";
import type { SceSelectorSourceType } from "@/lib/sce/list-selector/types";

/** The same semantic masters identify entities in discovery rows and selected
 * recipients. This changes presentation only, never selection or authority. */
const ENTITY_ICONS: Record<SceSelectorSourceType, SceIconRegistryName> = {
  PERSON: "people",
  USER: "people",
  TEAM: "team",
  ORG_UNIT: "org-unit",
  ROLE: "roles-access",
  TARGET_GROUP: "target-group",
  EXTERNAL_CONTACT: "contact",
};

export function SceSelectorEntityIcon({ type, size = 20 }: { type: SceSelectorSourceType; size?: SceIconSize }) {
  return <ProductDomainSceIcon name={ENTITY_ICONS[type]} size={size} />;
}

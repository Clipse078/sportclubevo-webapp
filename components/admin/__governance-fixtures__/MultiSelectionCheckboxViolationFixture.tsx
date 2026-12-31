import { SceCheckbox as LegacySelection } from "@/components/sce/forms/SceCheckbox";

export function MultiSelectionCheckboxViolationFixture() {
  return <><LegacySelection aria-label="Select item" /><span role={"checkbox"} aria-checked={false}>Legacy selection</span></>;
}

/** Independent purposes; importing a person never supplies a decision. */
export const CONSENT_CATEGORIES=[
 "WEBSITE_GROUP_PHOTOS","WEBSITE_INDIVIDUAL_PHOTOS",
 "SOCIAL_GROUP_PHOTOS","SOCIAL_INDIVIDUAL_PHOTOS",
 "VIDEO_PUBLICATION","NAME_PUBLICATION","INTERNAL_PUBLICATIONS",
 "PRINT_PUBLICATIONS","SPONSOR_ADVERTISING",
] as const;
export type ConsentCategory=typeof CONSENT_CATEGORIES[number];
export const CONSENT_CATEGORY_LABELS:Record<ConsentCategory,string>={
 WEBSITE_GROUP_PHOTOS:"Website: Gruppen- und Teamfotos",
 WEBSITE_INDIVIDUAL_PHOTOS:"Website: Einzelfotos",
 SOCIAL_GROUP_PHOTOS:"Social Media: Gruppen- und Teamfotos",
 SOCIAL_INDIVIDUAL_PHOTOS:"Social Media: Einzelfotos",
 VIDEO_PUBLICATION:"Videoveröffentlichungen",
 NAME_PUBLICATION:"Namensveröffentlichung",
 INTERNAL_PUBLICATIONS:"Interne Vereinspublikationen",
 PRINT_PUBLICATIONS:"Gedruckte Vereinspublikationen",
 SPONSOR_ADVERTISING:"Sponsorwerbung",
};
export function isConsentCategory(value:unknown):value is ConsentCategory{
 return typeof value==="string"&&(CONSENT_CATEGORIES as readonly string[]).includes(value);
}

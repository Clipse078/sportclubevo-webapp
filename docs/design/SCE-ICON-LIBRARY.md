# SCE vector icon library

[Open the searchable catalogue](./sce-icons.html) in a browser. It runs offline. Search by name, German label, alias or category. Compare sizes from 12 to 48 px and toggle inherited colour. The catalogue mirrors product artwork. Its Lucide section inventories named imports from tracked TypeScript sources under app, components and lib. It does not enumerate dynamic lookups, bespoke inline SVGs or external assets.

## Prototype comparison · 12 December 2026

[Explore the 1,050 prototypes](./icon-studies.html) or [download all scores](./icon-ratings.csv). Each of 105 product icons has two independently drawn compositions with five treatments each. Signature uses the core copper silhouette, Contour emphasizes outlines, Enamel adds a tinted offset, Badge introduces a circular frame and Velocity adds motion strokes. The study shows 40 and 16 px together. Select Winners only to see the applied collection.

In the second pass, Optical replaces one Velocity candidate for 33 product names and one Technical candidate for 68 utility names. The scale and stroke pairs in `scripts/icon-studies/optical.ts` came from a 35-combination grid per name plus a second pass on five product shapes. Scaling stays centred inside the original control. Optical uses the Signature or Balanced scoring preference. The gallery keeps ten candidates per name. The original comparisons are in commit `9fef43a28`.

The score is a design heuristic. Chromium rasterizes each candidate at 16, 20 and 32 px. Optical penalties measure ink coverage, centre of mass, edge contact and the share of strong pixels. Weight those sizes 45%, 35% and 20%. Subtract the weighted penalty from ten and apply the documented composition and treatment preferences in `scripts/icon-studies/select.tsx`. Those preferences favour a recognizable metaphor, source fidelity and restrained navigation controls. Select the highest unrounded score. Printed values are rounded to two decimals. Scores do not measure user recognition or accessibility compliance.

The two drawing sets live in `scripts/icon-studies/drawings.ts`. The generated `copper-selection.ts` contains only the 105 winners. Product surfaces use the shared renderer in `CopperArtwork.tsx`. Logos and protected master specimens stay separate.

[Utility studies](./utility-studies.html) and [utility scores](./utility-ratings.csv) cover 255 imported names for 248 distinct Lucide glyphs. Each retains its source paths with five line treatments at full and compact scale. The same measurements apply with style preferences in scripts/icon-studies/utility.tsx. Aliases share a winner. Generated CSS targets screen SVGs with stroke-width 2 outside forced colours. Explicit non-default weights stay intact. Use Playwright Chromium with the repository dependencies when regenerating. Rasterization can vary by browser version.

## Choose an icon

Use the navigation mapping in `lib/nav/nav-destination-sce-icons.ts` for destinations and `ProductDomainSceIcon` for domain concepts. Both request Tulip artwork and fall back to the existing SCE master. Use Lucide for utility actions only. Keep the accessible name on an icon-only button. Use a title for a standalone meaningful image.

```tsx
import { SceIcon } from "@/components/design-system/icons/SceIcon";

<SceIcon name="tasks" artwork="tulip" size={24} title="Aufgaben" />
<button aria-label="Suchen"><SceIcon name="search" artwork="tulip" size={20} /></button>
<span data-icon-tone="inherit"><SceIcon name="attention" size={20} /> Dringend</span>
```

## Artwork and colour

The reference is Tulip Digital's website repository at 968e56f, under `public/icons/copper-gradient`. Six glyphs use the source paths. Local Chromium produced identical 40 px screenshots at the same screen position on white for each pair.

| SCE name | Tulip SVG |
| --- | --- |
| tasks | implementation-completed-task |
| search | problem-discovery-inspect |
| website | websites-identity-digital-presence |
| mobile-app | mobile-apps-app-tiles |
| block-library | solution-design-layers |
| website-navigation | consulting-compass |

All 105 registry names have dedicated 40-unit artwork in the shared copper family. The product, navigation, activity, finance, notification and dashboard entry points request `artwork="tulip"`. The unqualified component retains the V2 master for the specimen and geometry tests.

In composition A, the six original mappings above and `integration` (Tulip `ai-integration`) use Tulip geometry. The following additional paths come from the SportClubEvo website release `ec243a5` under `public/icons`.

| Webapp | Website SVG |
| --- | --- |
| calendar | platform-overview/W02.svg |
| infoboard | platform-overview/I01.svg |
| homepage-builder | platform-overview/V04.svg |
| week-planner | product-features/W01.svg |
| planning | product-features/P01.svg |
| people | product-features/R01.svg |
| communication | product-features/C01.svg |
| publish | product-features/U01.svg |
| standings | product-features/F02.svg |
| news | product-features/N04.svg |
| history | product-features/T01.svg |
| competition | product-features/G02.svg |
| facility | product-features/L01.svg |
| notifications | product-features/B07.svg |

The product-feature drawings keep the website path data and detail widths. They use the shared Tulip copper and highlight treatment. The other 84 registry entries are SCE extensions. For future work choose the existing domain glyph before adding a new drawing. The registry coverage test requires artwork for every entry.


- Draw the outline and solid detail on a 40-unit grid in `scripts/icon-studies/drawings.ts`. Use round joins, a 2.1 stroke and a 0.55 highlight. Below 24 px the outline increases to 2.8 for legibility.
- `IconPaint.tsx` supplies the shared copper gradient (#db8c57 → #bd6334 at 43% → #873b22) once in the root layout. The 24, 40 and 64 unit gradients also paint straight lines with zero-area bounding boxes.
- `app/icon-paint.css` applies the finish to SCE, animated navigation and Lucide strokes. Put `data-icon-tone="inherit"` on a wrapper where foreground contrast or status carries meaning. Check custom themes explicitly. Print and forced colours use the underlying vector styling. Logos, favicons, illustrations, emails and PDFs are separate assets.
- Keep raw approved masters intact. Add new domain names to the typed registry before mapping them. Rebuild the catalogue and inspect 16, 20, 24 and 48 px on desktop and mobile. Check dark and solid controls, focus, disabled and forced colours.

## Rebuild from the repository root

```sh
npx tsx scripts/icon-studies/select.tsx
npx tsx scripts/icon-studies/utility.tsx
npx tsx scripts/render-icon-library.tsx
npx vitest run components/design-system/icons/__tests__ NavDestinationSceIcon ProductDomainSceIcon AnimatedNavIcon nav-destination-sce-icons --maxWorkers=2
```

Commit the catalogue alongside its sources. Review the resulting icons in the actual signed-in pages before release.

## Verification on 12 December 2026

All six mapped SVGs from https://tulip-digital.ch/icons/copper-gradient/ matched the corresponding local Tulip sources after line-ending and outer whitespace normalization. The rebuilt catalogue matched the reference paths and Chromium screenshots at 40 px on white. SCE-specific extensions share the style. These pixel checks apply to the original Signature treatments. Other source mappings share geometry with the website and intentionally adapt colour and small-size stroke widths.

## Pitch and venue selection · 13 December 2026

Use components/design-system/icons/PitchGlyph.tsx for operational surfaces. Touchline (01, default) identifies a pitch. Venue (05, variant="venue") marks location selection or search once per control. Use 20 px square in pickers. Label standalone icons via title. Leave decorative icons hidden from assistive tech. Preserve hall and dressing-room icons, geographic pins and stateful diagrams showing available pitch halves. The historical master catalog is unchanged. Use the warm white shell for browser reviews. Legacy navy is a contrast regression case only.

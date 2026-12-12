# SCE vector icon library

[Open the searchable catalogue](./sce-icons.html) in a browser. It runs offline. Search by name, German label, alias or category. Compare sizes from 12 to 48 px and toggle inherited colour. The catalogue mirrors product artwork. Its Lucide section inventories named imports from tracked TypeScript sources under app, components and lib. It does not enumerate dynamic lookups, bespoke inline SVGs or external assets.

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

SCE extensions cover dashboard, calendar, training, attendance, tournament, team, receipt, document, documents, finance and notification. The remaining registry entries retain their existing shapes. Omitting `artwork` selects the existing master. This preserves the V2 geometry contract independently of the new on-screen colour treatment.

- Draw the outline and solid detail on a 40-unit grid in `components/design-system/icons/CopperGlyph.tsx`. Use round joins, a 2.1 stroke and a 0.55 highlight. Below 24 px the outline increases to 2.8 for legibility.
- `IconPaint.tsx` supplies the shared copper gradient (#db8c57 → #bd6334 at 43% → #873b22) once in the root layout. The 24, 40 and 64 unit gradients also paint straight lines with zero-area bounding boxes.
- `app/icon-paint.css` applies the finish to SCE, animated navigation and Lucide strokes. Put `data-icon-tone="inherit"` on a wrapper where foreground contrast or status carries meaning. Check custom themes explicitly. Print and forced colours use the underlying vector styling. Logos, favicons, illustrations, emails and PDFs are separate assets.
- Keep raw approved masters intact. Add new domain names to the typed registry before mapping them. Rebuild the catalogue and inspect 16, 20, 24 and 48 px on desktop and mobile. Check dark and solid controls, focus, disabled and forced colours.

## Rebuild from the repository root

```sh
npx tsx scripts/render-icon-library.tsx
npx vitest run components/design-system/icons/__tests__ NavDestinationSceIcon ProductDomainSceIcon AnimatedNavIcon nav-destination-sce-icons --maxWorkers=2
```

Commit the catalogue alongside its sources. Review the resulting icons in the actual signed-in pages before release.

## Verification on 12 December 2026

All six mapped SVGs from https://tulip-digital.ch/icons/copper-gradient/ matched the corresponding local Tulip sources after line-ending and outer whitespace normalization. The rebuilt catalogue matched the reference paths and Chromium screenshots at 40 px on white. SCE-specific extensions share the style. Only the six mappings above have verified one-to-one equivalence.

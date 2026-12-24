# Match identity · 24 December 2026

Independent preview from STAGE `7a6c65175624370598c9ccf93dc23d1599df5ec8`. Existing shared ClubCrest primitive used by match cards, including week planning. This change does not modify the adjacent score, status, team data, link destinations or authorization. No database, role, tenant, provider, artwork URL or cache policy changes.

## Regression and correction

- In real Chromium, with an invalid inline PNG already failed before hydration, the previous implementation left the broken image instead of showing initials. Its decorative fallback children exposed extra image names to assistive technology. Wide three-letter initials needed 18 px inside a 16 px micro slot.
- Inspect a completed image on attachment, scope failure to the rendered URL and recover when the URL changes. Preserve the original aspect ratio and dimensions. Decorative variants remain hidden. Standalone fallbacks keep the full accessible name. Micro slots display two initials. Neutral fallbacks use the registry club shield. Copper White gradient is restricted to fallback surfaces, disabled in forced colors.
- Persisted synthetic browser test in the design suite. Server render, hydration, post-hydration failure, working 4:1 SVG, keyboard swaps, all six densities, decorative initials and shield, long initials, forced colors, dark mode, reduced motion, 320/390/768/1180/1600/2560/3440/5120 px and 2× root font size. No external requests. Standalone Tailwind fixture with the real crest, club identity, artwork and rendering code. Inspected dense fixture screenshots at 320 and 1180.
- Synthetic production React + Chromium CPU check, no throttling, 200 missing crests including 40 neutral fallbacks, 5 warmups and 30 alternating paired mounts per width. Local render-through-layout budget 100 ms and no height shift. Median/p95 in ms at 320 px 6.6/7.9 → 6.0/7.9, at 1180 px 3.5/6.7 → 3.2/6.5, at 5120 px 3.6/4.6 → 3.2/5.4. No height shift at any measured width. Redundant image roles 200 → 0 in this all-decorative sample. These measurements are noisy and exclude paint, authentication, images over the network and navigation.
- Route acceptance remains unverified. Repeat within signed-in week planner and match detail with authorized clubs, branding, real artwork and missing artwork, screen reader, native zoom, contrast and performance traces. No release.

## Independent checkpoint

[Material #1127](https://github.com/Clipse078/sportclubevo-webapp/pull/1127) `36ed90cfd8cf7ae3ccebc1afbf5bf718fef1b807` passed 51478859348, 51478859396, 51478859303 and 51478859343. Exact [deployment](https://sportclubevo-webapp-stage-kmcwx3er8-mds-projects-462da62c.vercel.app/vereinsleitung/material) READY. Probe reached application login. [Events #1123](https://github.com/Clipse078/sportclubevo-webapp/pull/1123) parent f8de8636 passed all three runs and had an exact READY build. Check the subsequent theme correction at `8e04644c1c74adb6a6984f068ca7a2b5df854da6`.

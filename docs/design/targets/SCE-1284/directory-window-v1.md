# OA11 · People directory window v1
Status: proposed, 1 January 2027. No approval or QA score yet.

Retain the existing Personen page, canonical person cards, role badges, KPI strip, search and filter controls. Use the same compact previous/next pattern as [register window v2](register-window-v2.svg), adapted to a 40-person directory page.

Desktop (1440): KPI strip above the search/filter row, role chips below it. Maximum 40 existing list rows. After the list, centre the exact result range (e.g. 41–55 von 55 Personen angezeigt), then Zurück / Seite 2 von 2 / Weiter. Disable the unavailable direction. The first profile receives keyboard focus on a page change.

Mobile (320/390): retain wrapped chips, vertically stacked filter controls, existing avatar/profile cards, touch targets at least 44px, no horizontal overflow. Page labels may wrap, never collapse the result count or obscure an action. Search changes reset to page one; show a brief accessible loading message without old rows; a failed/denied request clears the list and shows retry. No checkbox or new permission controls.

Capture actual authenticated synthetic views on the exact candidate for both directory-only and authorised contact personas, page 1/2, a zero-hit filter, and role/guardian search. Compare against this pattern and the existing People workspace; independent UI, UX, workflow and performance 9.5/10 remain mandatory.

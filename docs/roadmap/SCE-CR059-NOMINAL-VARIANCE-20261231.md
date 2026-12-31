# CR059 · Canonical receipt bill / obligation nominal variance — STAGE candidate

## User-visible increment
Material → Teambedarf → Wareneingang und Rechnungsbelege → valid linked approved bill → Mit Finanzverpflichtung vergleichen. Finance-authorized users search existing active/fulfilled commitments, select one deliberately and compare the entire canonical bill amount against the current canonical commitment amount. Integer minor-unit difference only when currencies match; above/equal/below clearly distinguished, with no conversion for currency mismatch. Fresh changes and later voids reflected on reload. A comparison does not establish a financial relationship or confirm that invoice and commitment share a tax or accounting basis.

## Safety and scope
- Current Material, Teams, People, Finance VIEW/ADMIN and explicit canonical commitment VIEW required. No new grants. Same tenant and canonical team-season/source record, current independently approved/paid bill, existing active/fulfilled approved or not-required commitment. Fresh permission and denial checked before and after read-only repeatable-read snapshot. No foreign tenant or cancelled/draft obligation disclosure.
- No financial mutation, monetary amount copy, new evidence link, stock/cart change, actual posting, approval, automatic match, tax split or reservation. Whole bills can cover multiple receipts: never sum or infer team costs from these comparisons.
- Search is bounded to 30 results; selected exact eligible commitment ID is separately resolved. No missing amount interpreted as zero; unsupported currency/invalid values fail closed.
- Remaining original CR059 scope: persistent authorized reservations/commitments, actual economic-obligation reconciliation/allocations, tax/freight variance breakdown and correction; held with PR #1240 and its separate migration gate. Independent 9.5 score, exact visual comparison and protected hosted runtime verification remain open.

Targets: [desktop](../design/targets/CR059/receipt-bill-variance-v1.svg) · [mobile](../design/targets/CR059/receipt-bill-variance-mobile-v1.svg).

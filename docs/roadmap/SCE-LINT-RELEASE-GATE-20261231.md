# STAGE lint release gate — 31 December 2026

The full repository lint command remains **red**: 247 pre-existing errors and 893 warnings in the audited STAGE base. This is not a claim that all lint issues have been fixed. The error baseline includes 103 files and retains original rule, first-line diagnostic, source coordinates, multiplicity, and exact Git blob SHA. Errors such as React hook-order violations still need dedicated remediation.

Evidence:
- STAGE `adc2bd1a69d8a23dea74f30128b32e6d0430b8ee`: [audit job](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52925933744/job/163856923586).
- CR043 exact candidate `e1fdd3e7bc68bf88133d12d02e091b7729347282`: [audit](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52925165774).
- CR039/041 exact candidate `78179d2618258824d6920706ad6498aed9e46dfe`: [audit job](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52925933744/job/163856924156).
- All three scans have 247 identical error fingerprints and 893 warnings. Neither release candidate modifies any file with an existing lint error.

## Release policy

The STAGE-only CI job runs the normal full ESLint command without disabling rules, checks the exact PR head and STAGE base, and accepts only exact pre-existing errors in byte-identical legacy files. Any new diagnostic, increased count, fatal error, error in a new or modified file, malformed report, or ESLint execution error fails the gate. Warnings remain reported; this gate does not claim warning-free lint. The initial reviewed manifest is bound to the audited STAGE base. Subsequent candidates must use the manifest from their exact base and cannot silently modify it.

Do not treat this job as full repository lint success, independent 9.5/10 acceptance, production authorization, or a substitute for integrated builds, type checks, security, exact focused functional/browser tests, deployment and authorized runtime verification. Do not promote this exception to PROD. Maintain and prioritize separate remediation until full lint is clean; then remove the temporary baseline gate in a separately reviewed change.

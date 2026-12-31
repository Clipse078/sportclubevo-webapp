# First-six cold read isolation — 31 December 2026

Evidence: comparative run 52952301377 on ea4a1f8bf1019e582916b2ce2cde299a5efa9c87; superseded STAGE baseline 44fa496d2d0a2f8dddf010ffd6e7469c9c585f20.

- Constrained phone cold-server LCP: memberships 4096 ms, tariffs 3592 ms; HOLD. No score exception.
- Membership catalogue now loads its narrow read-only module; mutation and audit implementation stay behind mutation service imports. Independent catalogue and manager module load overlap the fresh rights check. Private usage stays behind that same fresh check; no permission/cache changes.
- Team directory imports the existing access-only member import helper, rather than CSV parsing, archive, and mutation service.
- Exact integrated mobile compatibility tests added to existing typecheck runner; no new runner. Keep exact build, whole repository lint, functional signed-in and comparable performance gates.
- No claim of cold-path improvement until measured on the exact new baseline and candidate. No hosted signed-in or independent 9.5 acceptance.

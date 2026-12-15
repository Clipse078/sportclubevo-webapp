# Create in SportClubEvo

Adopted 15 December 2026 for all modules. Preserve the current workspace, selected tenant, season, parent record and filters.

## Choose the smallest complete interaction

- A quick task or a single link to the current parent stays inline. Keep existing contextual creation on strategy and goal details inline.
- Use the shared Dialog with presentation="create" and size="workspace" for multi-field forms launched from a toolbar. A right panel up to 48rem wide becomes full screen on phones. Use the same action name at the trigger and heading. Show the selected parent underneath.
- Keep confirmation dialogs brief. Use a dedicated page for a long workflow with steps, review or durable drafts such as importing members and issuing batch invoices.

## Review checklist

Use one primary action, a clear cancel action, explicit labels and visible validation. Include avatars in people selectors. Keep dates local with weekday and 24-hour time. Restore focus when closing. Keep unsaved changes on failed submissions. Guard Escape, close, backdrop and cancel consistently for dirty forms. Prevent duplicate submissions and enforce permissions on the server.
Check keyboard navigation, touch, scrolling, long labels, narrow phones, desktop and ultrawide. Check the created item appears in the correct context and persists after reload. Verify with an independent restricted user. Aim for 9.5/10 design and workflow and at least 9/10 performance.

## Rollout

First implementation covers the strategy, goal and task workspace toolbars and the shared club development composer. Billing, clubs, communication campaigns, messages, templates, audiences, news, organisation units, site pages, roles, tenants and platform users opt into the shared layout. Each still needs its own save, dirty-state and responsive review before sign-off.

Use the [route and form inventory](SCE-CREATION-INVENTORY.md) to review the remaining creation triggers module by module, including shortcuts, empty states and deep links. Start with dashboard and calendar, Spielbetrieb, members and teams, then Finance, sponsoring, documents and administration. Record the route, interaction choice, permissions, devices, tested revision and outstanding issues in the page quality roadmap.

/**
 * Retired automatic permissions hook. Existing operational automation calling
 * this path must use the separately reviewed role-management workflow instead.
 * Do not open a database connection, even if legacy apply flags are set.
 */
console.error(
  "[post-deploy-club-admin-reconcile] Retired: migration approval does not authorize permission reconciliation. Review grants separately using the role-management workflow.",
);
process.exitCode = 1;

/** Payload schema version stored in payloadJson.v */
/** v5 — bind persisted payload to current actor scope, not only age (CR075). */
export const PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION = 5 as const;

/** Maximum age before a projection is considered stale and triggers background rebuild. */
export const PERSONAL_DASHBOARD_READ_MODEL_MAX_AGE_MS = 5 * 60 * 1000;

/** Rebuild horizon: feed window + one calendar month padding is applied at rebuild time. */
export const PERSONAL_DASHBOARD_REBUILD_FEED_DAYS = 14;

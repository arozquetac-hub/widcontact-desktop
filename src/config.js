'use strict';

// Everything the app trusts is fixed here. No address comes from the page or from disk.
const ORIGIN = 'https://widcontact.com';

module.exports = Object.freeze({
  ORIGIN,
  START_URL: `${ORIGIN}/estudio?mode=login`,
  BRIDGE_ENDPOINT: `${ORIGIN}/api/live/bridge`,
  TIKFINITY_URL: 'ws://127.0.0.1:21213/',
  // TikTok Login Kit runs inside the window so its return cookie reaches WidContact.
  LOGIN_HOSTS: Object.freeze(['tiktok.com', 'tiktokv.com']),
  UPDATE_CHECK_TIMEOUT_MS: 12000,
  UPDATE_RECHECK_MS: 4 * 60 * 60 * 1000,
});

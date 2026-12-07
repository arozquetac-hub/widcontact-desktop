'use strict';

// Everything the app trusts is fixed here. No address comes from the page or from disk.
const ORIGIN = 'https://widcontact.com';

module.exports = Object.freeze({
  ORIGIN,
  START_URL: `${ORIGIN}/estudio?mode=login`,
  UPDATE_CHECK_TIMEOUT_MS: 12000,
  UPDATE_RECHECK_MS: 4 * 60 * 60 * 1000,
});

'use strict';
/** Hours -> "1h", "7 days", or "off". */
const age = (h) => (!h ? 'off' : h < 48 ? `${h}h` : `${h / 24} days`);

module.exports = { age };

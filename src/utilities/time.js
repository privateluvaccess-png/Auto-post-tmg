'use strict';
const tz = () => process.env.TIMEZONE || 'UTC';

function formatDateTime(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: tz(), day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(value));
}

const isoNow = (offsetMs = 0) => new Date(Date.now() + offsetMs).toISOString();

module.exports = { formatDateTime, isoNow };

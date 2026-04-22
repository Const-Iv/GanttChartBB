/**
 * Frontend/CommonJS compatibility shim.
 * The canonical implementation lives under backend/src so production backend stays self-contained.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports -- CommonJS shim forwards to the backend-owned canonical module.
const reportingCalendar = require("../../backend/src/lib/reportingCalendar");

module.exports = reportingCalendar;
module.exports.default = reportingCalendar;

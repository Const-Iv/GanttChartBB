/**
 * Frontend/CommonJS compatibility shim.
 * The canonical implementation lives under backend/src so production backend stays self-contained.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports -- CommonJS shim forwards to the backend-owned canonical module.
const taskLoadModel = require("../../../backend/src/lib/taskLoadModel");

module.exports = taskLoadModel;
module.exports.default = taskLoadModel;

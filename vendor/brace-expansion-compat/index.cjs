"use strict";

/* eslint-disable @typescript-eslint/no-require-imports */

const safeBraceExpansion = require("brace-expansion-safe");

module.exports = safeBraceExpansion.expand;
module.exports.expand = safeBraceExpansion.expand;
module.exports.EXPANSION_MAX = safeBraceExpansion.EXPANSION_MAX;

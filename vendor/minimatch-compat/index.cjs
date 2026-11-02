"use strict";

/* eslint-disable @typescript-eslint/no-require-imports */

const patched = require("minimatch-safe");

module.exports = Object.assign(patched.minimatch, patched);

// shortcut: legacy consumers only use makeRe().test(); keep matching on the patched engine.
module.exports.makeRe = (pattern, options) => {
  const matcher = new patched.Minimatch(pattern, options);
  return { test: (value) => matcher.match(value) };
};

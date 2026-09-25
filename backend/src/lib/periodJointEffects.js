"use strict";

const difference = (before, after) => ({
  calendarDays: before.deadline && after.deadline
    ? Math.round((Date.parse(`${after.deadline}T12:00:00Z`) - Date.parse(`${before.deadline}T12:00:00Z`)) / 86400000) : null,
  plannedCost: before.plannedCost === null || after.plannedCost === null ? null
    : (Math.round(after.plannedCost * 100) - Math.round(before.plannedCost * 100)) / 100,
  fullCost: before.forecastAtCompletion === null || after.forecastAtCompletion === null ? null
    : (Math.round(after.forecastAtCompletion * 100) - Math.round(before.forecastAtCompletion * 100)) / 100,
});

// Keep unavailable intermediate outcomes null. Only join consecutive steps
// whose interior states have independently provable conflicts and valid ends.
const buildPeriodJointEffects = (chain, states) => {
  const effects = [];
  const ready = state => state?.valid && state.complete;
  for (let first = 0; first < chain.length; first += 1) {
    const before = states[chain[first].beforeKey];
    if (chain[first].delta !== null || !ready(before)) continue;
    const conflictKeys = [];
    for (let last = first; last < chain.length; last += 1) {
      const next = states[chain[last].afterKey];
      if (ready(next)) {
        if (conflictKeys.length) {
          effects.push({ firstStep: first, lastStep: last,
            inputIds: chain.slice(first, last + 1).flatMap(step => step.inputIds),
            beforeKey: before.key, afterKey: next.key, conflictKeys, delta: difference(before.outcome, next.outcome) });
          first = last;
        }
        break;
      }
      if (!next?.complete || next.valid || !next.quality.infeasibilityProven || !next.conflict) break;
      conflictKeys.push(next.key);
    }
  }
  return effects;
};

const reconciledPeriodDeltas = (chain, jointEffects) => chain.flatMap((step, index) => {
  const joint = jointEffects.find(effect => effect.firstStep <= index && effect.lastStep >= index);
  return joint ? index === joint.firstStep ? [joint.delta] : [] : [step.delta];
});

module.exports = { buildPeriodJointEffects, reconciledPeriodDeltas };

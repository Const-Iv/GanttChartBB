import type { ScenarioCatalog, ScenarioPlanningConstraint } from "@/lib/types";

export function withTrialCapacity(catalog: ScenarioCatalog, policy?: ScenarioPlanningConstraint | null): ScenarioCatalog {
  const trials = policy?.trialWeeklyHours;
  if (!trials || !Object.keys(trials).length) return catalog;
  return {
    ...catalog,
    resources: catalog.resources.map(resource => Object.hasOwn(trials, resource.id)
      ? { ...resource, maxUnits: trials[resource.id] } : resource),
    resourceLoads: catalog.resourceLoads.filter(entry => !Object.hasOwn(trials, entry.resourceId)),
  };
}

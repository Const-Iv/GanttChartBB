export interface TinyJob {
  id: string;
  resource: number;
  duration: number;
  predecessors: string[];
}

/** Exhaustive day-state oracle: homogeneous days, non-preemptive integer jobs,
 * successor starts after the predecessor's inclusive completion day (GanttBB FS lag 1),
 * one exclusive resource per job, no calendars, budgets, manual bounds or WIP.
 * Independent of all production scheduling, queue, repair and validation code. */
export const exactSmallMakespan = (jobs: TinyJob[]): number => {
  if (jobs.length > 8 || new Set(jobs.map(job => job.resource)).size > 3
    || jobs.some(job => !Number.isInteger(job.duration) || job.duration < 1 || job.duration > 8)
    || new Set(jobs.map(job => job.id)).size !== jobs.length) throw new Error("Unsupported exact-oracle model");
  const index = new Map(jobs.map((job, i) => [job.id, i]));
  const predecessors = jobs.map(job => job.predecessors.map(id => {
    const i = index.get(id);
    if (i === undefined) throw new Error("Unknown predecessor");
    return i;
  }));
  let states = [jobs.map(() => -1)];
  const seen = new Set<string>();
  const horizon = jobs.reduce((sum, job) => sum + job.duration, 0);
  for (let day = 0; day <= horizon; day += 1) {
    const next: number[][] = [];
    for (const state of states) {
      if (state.every(remaining => remaining === 0)) return day;
      const occupied = new Set(jobs.filter((_, i) => state[i] > 0).map(job => job.resource));
      const available = jobs.map((_, i) => i).filter(i => state[i] === -1
        && predecessors[i].every(p => state[p] === 0) && !occupied.has(jobs[i].resource));
      for (let mask = 0; mask < 2 ** available.length; mask += 1) {
        const used = new Set(occupied);
        const started = [...state];
        let compatible = true;
        available.forEach((i, bit) => {
          if (!(mask & (1 << bit))) return;
          if (used.has(jobs[i].resource)) compatible = false;
          used.add(jobs[i].resource);
          started[i] = jobs[i].duration;
        });
        if (!compatible) continue;
        const afterDay = started.map(remaining => remaining > 0 ? remaining - 1 : remaining);
        const key = afterDay.join(",");
        if (seen.has(key)) continue;
        seen.add(key);
        next.push(afterDay);
      }
    }
    states = next;
  }
  return Infinity;
};

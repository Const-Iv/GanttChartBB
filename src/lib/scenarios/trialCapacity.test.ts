import { expect, it } from "vitest";
import type { ScenarioCatalog } from "@/lib/types";
import { parseDateKey } from "@/lib/schedule/dates";
import { createResourceDailyCapacityResolver } from "@/lib/resources/resourceCalendar";
import { calculateScenarioScheduleIteratively } from "./scenarioPageSeams";
import { getScenarioPlanningInputHash } from "./planningConstraints";
import { withTrialCapacity } from "./trialCapacity";

it("uses the trial across dated rates and leaves all employees' histories intact", () => {
  const d = parseDateKey;
  const catalog: ScenarioCatalog = {roles:[],taskTypes:[],workNorms:[],resourcePayments:[],resourceRates:[],resourceCalendars:[],
    resources: Array.from({length:14}, (_,i)=>({id:String(i),firstName:"QA",lastName:"",isActive:true,maxUnits:40,roleId:null,hourlyRate:1,color:"#000000"})),
    resourceLoads:[],administrativeWorkloadNorms:[]};
  catalog.resourceLoads = catalog.resources.flatMap(r => [ [1,40], [14,35], [21,38] ].map(([date,hours]) => ({
    id:r.id+"-"+date,resourceId:r.id,effectiveDate:d("2026-12-"+String(date).padStart(2,"0")),maxUnits:hours })));
  catalog.administrativeWorkloadNorms = catalog.resources.map(r=>({id:r.id,resourceId:r.id,effectiveDate:d("2026-12-01"),
    mode:"hours",fixedWeeklyHours:2.5,capacityPercent:0,dailyHoursPerWorkingDay:0,weeklyCategoryHours:0,otherWeeklyHours:0}));
  const original = JSON.stringify(catalog);
  const overlay = withTrialCapacity(catalog,{mode:"none",trialWeeklyHours:{"0":32}});
  const capacity = createResourceDailyCapacityResolver(overlay);
  for (const date of ["2026-12-07","2026-12-14","2026-12-21"]) expect(capacity("0",d(date))*5).toBeCloseTo(29.5);
  expect(capacity("1",d("2026-12-07"))*5).toBeCloseTo(37.5);
  const reset = createResourceDailyCapacityResolver(withTrialCapacity(catalog,{mode:"none",trialWeeklyHours:{}}));
  expect(reset("0",d("2026-12-14"))*5).toBeCloseTo(32.5);
  const lines = [{id:"line",taskTypeId:"work",units:1,customHoursPerUnit:34,assignments:[{resourceId:"0"}],dependencies:[]}];
  const start = d("2026-12-07");
  const context = {planningConstraint:{mode:"none" as const},reportingPeriods:[],serviceExpenses:[]};
  const trial = {...context,planningConstraint:{...context.planningConstraint,trialWeeklyHours:{"0":32}}};
  const baseSchedule = calculateScenarioScheduleIteratively(lines,start,catalog,null,context)!.schedule;
  const trialSchedule = calculateScenarioScheduleIteratively(lines,start,overlay,null,trial)!.schedule;
  expect(trialSchedule.forecastFinish).toBe("2026-12-14");
  expect(baseSchedule.forecastFinish).toBe("2026-12-11");
  expect(getScenarioPlanningInputHash(lines,start,overlay,trial)).not.toBe(getScenarioPlanningInputHash(lines,start,catalog,context));
  expect(JSON.stringify(catalog)).toBe(original);
});

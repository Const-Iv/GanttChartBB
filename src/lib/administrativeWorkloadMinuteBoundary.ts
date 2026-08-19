const MINUTES_PER_HOUR = 60;
const STORED_HOURS_DECIMALS = 4;
const DISPLAY_MINUTES_DECIMALS = 3;

const roundDecimal = (value: number, decimals: number) => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

export const administrativeHoursToUiMinutes = (hours: number) =>
  roundDecimal(hours * MINUTES_PER_HOUR, DISPLAY_MINUTES_DECIMALS);

export const administrativeUiMinutesToHours = (minutes: number) =>
  roundDecimal(minutes / MINUTES_PER_HOUR, STORED_HOURS_DECIMALS);

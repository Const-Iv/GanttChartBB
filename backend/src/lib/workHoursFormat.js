"use strict";

/** @param {number | null | undefined} hours */
const formatWorkHours = (hours) => {
  if (typeof hours !== "number" || !Number.isFinite(hours)) return "Нет данных";
  if (hours !== 0 && Math.abs(hours) < 1 / 60) return hours < 0 ? "−<1 мин" : "<1 мин";
  const minutes = Math.round(Math.abs(hours) * 60);
  return `${hours < 0 && minutes > 0 ? "-" : ""}${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
};

/** @param {number | null | undefined} hours */
const formatWorkDuration = (hours) => {
  const value = formatWorkHours(hours);
  return value.includes(":") ? `${value} ч` : value;
};

module.exports = { formatWorkHours, formatWorkDuration };

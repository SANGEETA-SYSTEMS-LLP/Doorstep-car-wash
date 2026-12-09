const DAY_MS = 86400000;

function parseIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}

export function createMonthlyWashSchedule(startDate, time, washCount) {
  const start = parseIsoDate(startDate);
  const count = Number(washCount);
  const amPm = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(time || "");
  if (amPm) {
    const hour = Number(amPm[1]) % 12 + (amPm[3].toUpperCase() === "PM" ? 12 : 0);
    time = `${String(hour).padStart(2, "0")}:${amPm[2]}:00`;
  }
  if (!start || !/^([01]\d|2[0-3]):[0-5]\d(?::00)?$/.test(time || "") || !Number.isInteger(count) || count < 1 || count > 31) return [];
  return Array.from({ length: count }, (_, index) => ({
    wash_number: index + 1,
    scheduled_date: new Date(start.getTime() + Math.round(index * 30 * DAY_MS / count)).toISOString().slice(0, 10),
    scheduled_start_time: time.length === 5 ? `${time}:00` : time,
  }));
}

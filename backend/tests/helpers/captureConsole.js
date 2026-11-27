export async function captureConsole(callback) {
  const levels = ["log", "warn", "error"];
  const originals = Object.fromEntries(levels.map(level => [level, console[level]]));
  const entries = [];

  for (const level of levels) {
    console[level] = (...args) => entries.push({ level, args });
  }

  try {
    return { result: await callback(), entries };
  } finally {
    for (const level of levels) console[level] = originals[level];
  }
}

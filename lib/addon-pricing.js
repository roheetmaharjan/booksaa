const DAY_MS = 24 * 60 * 60 * 1000;

export function calculateAddonProration(monthlyPrice, cycleEnd, durationDays, now = new Date()) {
  const end = new Date(cycleEnd).getTime();
  const remainingMs = Math.max(0, end - now.getTime());
  const cycleMs = Math.max(1, Number(durationDays) * DAY_MS);
  return {
    amount: Math.round(Number(monthlyPrice) * Math.min(remainingMs / cycleMs, 1) * 100) / 100,
    daysRemaining: Math.ceil(remainingMs / DAY_MS),
  };
}

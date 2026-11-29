export function normalizeDurationSeconds(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function computeOwnerRunInsights(runs = [], ownerUserId) {
  const insights = {};
  if (!ownerUserId || !Array.isArray(runs) || runs.length === 0) return insights;

  const ownerRuns = runs
    .filter((r) => r && r.userId === ownerUserId && r.trailId)
    .slice();

  const byTrail = new Map();
  ownerRuns.forEach((run) => {
    const key = String(run.trailId);
    if (!byTrail.has(key)) byTrail.set(key, []);
    byTrail.get(key).push(run);
  });

  byTrail.forEach((trailRuns) => {
    const passRuns = trailRuns.filter((r) => r.driftStatus !== 'fail' && normalizeDurationSeconds(r.duration) != null);
    if (!passRuns.length) return;

    const bestRun = passRuns.reduce((best, current) =>
      normalizeDurationSeconds(current.duration) < normalizeDurationSeconds(best.duration) ? current : best
    );
    const bestDurationS = normalizeDurationSeconds(bestRun.duration);

    const chronological = passRuns
      .slice()
      .sort((a, b) => Number(a.timestamp || 0) - Number(b.timestamp || 0));

    passRuns.forEach((run, idx) => {
      const durationS = normalizeDurationSeconds(run.duration);
      const previousRun = idx > 0 ? chronological[idx - 1] : null;
      const previousDurationS = previousRun ? normalizeDurationSeconds(previousRun.duration) : null;
      insights[run.id] = {
        isPersonalBest: run.id === bestRun.id,
        bestDurationS,
        deltaFromBestS: bestDurationS != null && durationS != null ? durationS - bestDurationS : null,
        previousDurationS,
        deltaFromPreviousS:
          previousDurationS != null && durationS != null ? durationS - previousDurationS : null,
        completedRunsOnTrail: passRuns.length,
      };
    });
  });

  return insights;
}

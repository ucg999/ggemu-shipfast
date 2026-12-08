// Shanghai 05:00. A journal from before the latest cutoff is eligible once;
// successful acknowledgements remove it, while failed uploads remain retryable.
export function playtimeUploadCutoff(now = Date.now()) {
  const day = 86400000;
  return Math.floor((now + 3 * 3600000) / day) * day - 3 * 3600000;
}
export function playtimeUploadDue(row, now = Date.now()) {
  return Array.isArray(row?.intervals) && row.intervals.length > 0
    && row.intervals[0].start < playtimeUploadCutoff(now);
}

export function playtimeUploadDue(row, now = Date.now()) {
  return Array.isArray(row?.intervals) && row.intervals.length > 0
    && row.intervals[0].start >= now - 7 * 86400000;
}

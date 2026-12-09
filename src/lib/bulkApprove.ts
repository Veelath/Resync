// Approving several payments: one at a time through the same checked route as a single approval, so one that fails
// (already decided, no connection) is reported and does not stop the others.

export interface BulkResult<T> { approved: T[]; failed: { item: T; reason: string }[] }

export async function approveEach<T>(items: T[], approve: (item: T) => Promise<unknown>, progress?: (done: number) => void): Promise<BulkResult<T>> {
  const result: BulkResult<T> = { approved: [], failed: [] };
  for (const item of items) {
    try {
      await approve(item);
      result.approved.push(item);
    } catch (problem) {
      result.failed.push({ item, reason: problem instanceof Error ? problem.message : 'Could not be approved.' });
    }
    progress?.(result.approved.length + result.failed.length);
  }
  return result;
}

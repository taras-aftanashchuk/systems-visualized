/**
 * Range assignor: each consumer in the group gets a contiguous range of the
 * topic's partitions. With P partitions and C consumers, every consumer gets
 * ⌊P / C⌋ partitions and the first P mod C consumers get one extra.
 *
 * A partition is never shared by two consumers of the same group, so any
 * consumer beyond the partition count sits idle.
 */
export function rangeAssign(numPartitions: number, consumerIds: readonly number[]): Map<number, number[]> {
  const consumers = [...consumerIds].sort((a, b) => a - b);
  const assignment = new Map<number, number[]>(consumers.map((id) => [id, []]));
  if (consumers.length === 0) return assignment;

  const perConsumer = Math.floor(numPartitions / consumers.length);
  const extra = numPartitions % consumers.length;

  consumers.forEach((id, i) => {
    const start = i * perConsumer + Math.min(i, extra);
    const count = perConsumer + (i < extra ? 1 : 0);
    assignment.set(
      id,
      Array.from({ length: count }, (_, j) => start + j),
    );
  });
  return assignment;
}

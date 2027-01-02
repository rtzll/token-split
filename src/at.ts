/** Read a required entry from an array aligned with another collection. */
export function at<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new RangeError(`Missing entry at index ${index}`);
  return item;
}

/**
 * Calculates the ranks for a character's 3 archetypes based on their level.
 * Following the rule that you increase all ranks evenly, ranking up in the same order.
 */
export function getArchetypeRanks(level: number): [number, number, number] {
  return [Math.ceil(level / 3), Math.ceil((level - 1) / 3), Math.ceil((level - 2) / 3)];
}

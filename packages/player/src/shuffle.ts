// Mélange les entrées en gardant le média courant à sa place (Fisher-Yates sur les autres positions).
export function shuffleKeepingCurrent<T>(entries: readonly T[], currentIndex: number, random: () => number = Math.random): T[] {
  const result = [...entries];
  const positions = result.map((_, index) => index).filter(index => index !== currentIndex);
  const values = positions.map(index => result[index]);
  for (let i = values.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [values[i], values[j]] = [values[j], values[i]];
  }
  positions.forEach((position, index) => { result[position] = values[index]; });
  return result;
}

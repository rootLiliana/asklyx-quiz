// Lugares con empates: las que sacaron el mismo puntaje comparten lugar, y el
// siguiente puntaje es el lugar que sigue (1, 2, 2, 3…), para que nadie quede
// "abajo" de alguien que hizo exactamente lo mismo.

export interface PlaceGroup<T> {
  place: number;
  score: number;
  players: T[];
}

export function groupByPlace<T extends { score: number }>(players: T[]): PlaceGroup<T>[] {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  const groups: PlaceGroup<T>[] = [];

  for (const player of sorted) {
    const last = groups[groups.length - 1];
    if (last && last.score === player.score) {
      last.players.push(player);
    } else {
      groups.push({ place: groups.length + 1, score: player.score, players: [player] });
    }
  }

  return groups;
}

// Lugar de cada jugadora en una lista ya ordenada por puntaje (de mayor a menor).
export function placesOf<T extends { score: number }>(sorted: T[]): number[] {
  const places: number[] = [];
  sorted.forEach((player, index) => {
    const previous = sorted[index - 1];
    places.push(previous && previous.score === player.score ? places[index - 1]! : (places[index - 1] ?? 0) + 1);
  });
  return places;
}

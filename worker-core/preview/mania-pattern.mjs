// Behavioral reference: rhythmgame-tools 2.0.0 (MIT), Pattern.group and
// PtnCombo templates, as called by Baka's pinned osu!bot Mania preview.
const GROUP_WINDOW_MS = 50;

export function maniaConnections(notes, laneFor) {
  const lanes = [];
  for (const note of notes) {
    const lane = laneFor(note);
    (lanes[lane] ??= []).push(note.time);
  }
  const columns = lanes.flatMap((times, lane) => [{ lane, times: times.sort((a, b) => a - b), index: 0 }]);
  const red = [];
  const purple = [];
  let previous = [];
  for (;;) {
    let first = Infinity;
    for (const column of columns) first = Math.min(first, column.times[column.index] ?? Infinity);
    if (first === Infinity) break;
    const group = [];
    for (const column of columns) {
      const time = column.times[column.index];
      if (time === undefined || time > first + GROUP_WINDOW_MS) continue;
      group.push({ lane: column.lane, time });
      column.index++;
    }
    // Pinned NumPy membership matches either element in its corresponding
    // column, not just whole rows. A group of <=3 on either side qualifies.
    const allowRed = Math.min(previous.length, group.length) <= 3;
    for (const from of previous) {
      for (const to of group) {
        if (from.lane === to.lane) purple.push([from, to]);
        else if (allowRed) red.push([from, to]);
      }
    }
    previous = group;
  }
  return { red, purple };
}

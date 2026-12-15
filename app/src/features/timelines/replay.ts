import type { BroadcastTimelineBeat } from "@gatcg/shared";

/** A highlight without a known turn stands alone, even between plays by the same player. */
export function replaySteps(beats: BroadcastTimelineBeat[]) {
  const steps: BroadcastTimelineBeat[][] = [];
  for (const beat of beats) {
    const current = steps.at(-1);
    const turn = current?.[0].turn;
    if (current && turn && turn.id === beat.turn?.id && turn.player === beat.turn.player) {
      current.push(beat);
    } else {
      steps.push([beat]);
    }
  }
  return steps;
}

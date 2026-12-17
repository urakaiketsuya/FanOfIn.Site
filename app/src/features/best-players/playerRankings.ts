import type { BestPlayersData } from '@gatcg/shared';

export function playerRankings(groups: BestPlayersData['rankings'], playerId: number) {
  return groups.flatMap(group => {
    const player = group.players.find(row => row.playerId === playerId);
    return player ? [{ group, player }] : [];
  }).sort((a, b) => a.player.rank - b.player.rank || b.player.score - a.player.score
    || a.group.card.localeCompare(b.group.card));
}

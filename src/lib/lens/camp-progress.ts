import type { CampCard, CampMission } from './camp-contract';

export type TeamMissionCell = {
  missionId: string;
  count: number;
  completed: boolean;
  latestSpecies: string | null;
};

export type TeamMissionRow = {
  teamName: string;
  completedCount: number;
  totalMissions: number;
  totalCards: number;
  allDone: boolean;
  cells: TeamMissionCell[];
  nextMissionId: string | null;
};

export type CampMissionDashboardData = {
  totalCards: number;
  totalSlots: number;
  completedSlots: number;
  completionPercent: number;
  completedMissionIds: string[];
  remainingMissionIds: string[];
  recommendedMissionId: string | null;
  rows: TeamMissionRow[];
};

/** Computes per-team 5-sense sticker completion progress, excluding moderated hidden cards. */
export function computeCampMissionProgress(
  teams: readonly string[],
  missions: readonly CampMission[],
  cards: readonly CampCard[],
): CampMissionDashboardData {
  const visibleCards = cards.filter((card) => !card.hidden);

  const missionGlobalCounts = new Map<string, number>();
  for (const mission of missions) {
    missionGlobalCounts.set(mission.id, 0);
  }
  for (const card of visibleCards) {
    if (missionGlobalCounts.has(card.missionId)) {
      missionGlobalCounts.set(card.missionId, (missionGlobalCounts.get(card.missionId) || 0) + 1);
    }
  }

  const completedMissionIds: string[] = [];
  const remainingMissionIds: string[] = [];
  for (const mission of missions) {
    const count = missionGlobalCounts.get(mission.id) || 0;
    if (count > 0) completedMissionIds.push(mission.id);
    else remainingMissionIds.push(mission.id);
  }

  let recommendedMissionId: string | null = null;
  if (remainingMissionIds.length > 0) {
    recommendedMissionId = remainingMissionIds[0];
  } else if (missions.length > 0) {
    let minMissionId = missions[0].id;
    let minCount = missionGlobalCounts.get(minMissionId) ?? Number.MAX_SAFE_INTEGER;
    for (const mission of missions) {
      const c = missionGlobalCounts.get(mission.id) ?? 0;
      if (c < minCount) {
        minCount = c;
        minMissionId = mission.id;
      }
    }
    recommendedMissionId = minMissionId;
  }

  const rows: TeamMissionRow[] = teams.map((teamName) => {
    const teamCards = visibleCards.filter((card) => card.teamName === teamName);
    const cells: TeamMissionCell[] = missions.map((mission) => {
      const matched = teamCards.filter((card) => card.missionId === mission.id);
      let latestCard: CampCard | null = null;
      for (const item of matched) {
        if (!latestCard || item.createdAt > latestCard.createdAt) {
          latestCard = item;
        }
      }
      return {
        missionId: mission.id,
        count: matched.length,
        completed: matched.length > 0,
        latestSpecies: latestCard ? latestCard.speciesKorean : null,
      };
    });

    const completedCount = cells.filter((cell) => cell.completed).length;
    const totalMissions = missions.length;
    const nextCell = cells.find((cell) => !cell.completed) ?? null;

    return {
      teamName,
      completedCount,
      totalMissions,
      totalCards: teamCards.length,
      allDone: totalMissions > 0 && completedCount === totalMissions,
      cells,
      nextMissionId: nextCell ? nextCell.missionId : null,
    };
  });

  const totalSlots = teams.length * missions.length;
  const completedSlots = rows.reduce((sum, row) => sum + row.completedCount, 0);
  const completionPercent = totalSlots > 0 ? Math.round((completedSlots / totalSlots) * 100) : 0;

  return {
    totalCards: visibleCards.length,
    totalSlots,
    completedSlots,
    completionPercent,
    completedMissionIds,
    remainingMissionIds,
    recommendedMissionId,
    rows,
  };
}

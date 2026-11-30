import { describe, it, expect } from "vitest";
import { buildSeasonGroups } from "./seasonGroups";
import type { SeriesLibraryEntry } from "../types/seriesLibrary";

function series(over: Partial<SeriesLibraryEntry> = {}): SeriesLibraryEntry {
  return {
    id: "1",
    tmdbId: 95396,
    title: "Ruptura",
    posterImage: null,
    status: "plan_to_watch",
    score: 0,
    firstAirDate: "2022-02-17",
    seasons: 2,
    episodes: 19,
    seriesStatus: "RELEASED",
    airStatus: "Returning Series",
    nextAiringEpisode: null,
    lastAiredEpisode: null,
    syncedAt: null,
    seasonList: [
      { number: 1, name: "Temporada 1", poster: null, episodeCount: 9, airDate: "2022-02-17" },
      { number: 2, name: "Temporada 2", poster: null, episodeCount: 10, airDate: "2025-01-17" },
    ],
    seasonStates: null,
    coverSeason: null,
    watchedAt: null,
    lastAccessAt: null,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    ...over,
  };
}

describe("buildSeasonGroups", () => {
  const providers = [{ name: "Apple TV", logo: "https://image.tmdb.org/t/p/w92/appletv.jpg" }];

  // Onde assistir é da série (o TMDB não dá por temporada): capa e temporadas mostram o mesmo.
  it("repete onde assistir da série na capa e em cada temporada", () => {
    const { groups } = buildSeasonGroups([series({ watchProviders: providers })]);
    const [group] = groups;
    expect(group.representative.watchProviders).toEqual(providers);
    expect(group.members.map((m) => m.watchProviders)).toEqual([providers, providers]);
  });

  it("série ainda não sincronizada fica com null", () => {
    const { groups } = buildSeasonGroups([series()]);
    expect(groups[0].members[0].watchProviders).toBeNull();
  });
});

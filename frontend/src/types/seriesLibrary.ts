import type { WatchProvider } from "./series";

export type SeriesLibraryStatus = "plan_to_watch" | "watched" | "rewatching" | "dropped";

export interface SeriesNextAiringEpisode {
  episode: number;
  airingAt: number;
  // Ausente nas linhas gravadas antes da coluna last_aired_episode existir.
  season?: number;
}

// Último episódio já exibido. Comparado com o nextAiringEpisode, diz se a
// temporada encerrou (ver utils/recentReleases.ts).
export interface SeriesLastAiredEpisode {
  season: number;
  episode: number;
  airDate: string;
}

export interface SeriesSeasonMeta {
  number: number;
  name: string | null;
  poster: string | null;
  episodeCount: number | null;
  airDate: string | null;
}

export interface SeriesSeasonState {
  status: SeriesLibraryStatus;
  score: number;
  notes?: string | null;
  // Última vez assistida. Em séries o último acesso é da temporada, não da série.
  lastAccessAt?: string | null;
}

export interface SeriesLibraryEntry {
  genres?: string[] | null;
  // Onde assistir (TMDB, BR, só assinatura); null = ainda não sincronizado.
  watchProviders?: WatchProvider[] | null;
  id: string;
  tmdbId: number;
  title: string;
  posterImage: string | null;
  status: SeriesLibraryStatus;
  score: number;
  firstAirDate: string | null;
  seasons: number | null;
  episodes: number | null;
  seriesStatus: string;
  // Status cru do TMDB ("Returning Series"/"Ended"/...); NULL até o primeiro sync.
  airStatus: string | null;
  nextAiringEpisode: SeriesNextAiringEpisode | null;
  lastAiredEpisode: SeriesLastAiredEpisode | null;
  syncedAt: string | null;
  seasonList: SeriesSeasonMeta[] | null;
  seasonStates: Record<string, SeriesSeasonState> | null;
  coverSeason: number | null;
  watchedAt: string | null;
  lastAccessAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSeriesLibraryEntry {
  genres?: string[] | null;
  tmdbId: number;
  title: string;
  posterImage?: string | null;
  status?: SeriesLibraryStatus;
  score?: number;
  firstAirDate?: string | null;
  seasons?: number | null;
  episodes?: number | null;
  seriesStatus?: string;
}

export interface UpdateSeriesLibraryEntry {
  genres?: string[] | null;
  watchProviders?: WatchProvider[] | null;
  title?: string;
  posterImage?: string | null;
  status?: SeriesLibraryStatus;
  score?: number;
  firstAirDate?: string | null;
  seasons?: number | null;
  episodes?: number | null;
  seriesStatus?: string;
}

export const SERIES_LIBRARY_STATUS_LABELS: Record<SeriesLibraryStatus, string> = {
  plan_to_watch: "Planejo Assistir",
  watched: "Assistido",
  rewatching: "Reassistindo",
  dropped: "Abandonado",
};

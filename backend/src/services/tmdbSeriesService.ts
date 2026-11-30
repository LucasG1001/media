import { cachedRequest, httpRequest } from "../lib/httpClient.js";
import { toWatchProviders } from "./tmdbWatchProviders.js";
import type {
  TmdbTvListItem,
  TmdbTvDetail,
  TmdbListResponse,
  SeriesCard,
  SeriesDetail,
  SeriesListResult,
  SeriesPageInfo,
  WatchProvider,
  SeasonMeta,
  SeasonDetail,
  TmdbSeasonDetail,
} from "../types/series.js";
import type { TmdbFindResponse } from "../types/movie.js";

const TMDB_URL = "https://api.themoviedb.org/3";
const CACHE_TTL_MS = 60 * 60 * 1000;
const IMAGE_BASE = "https://image.tmdb.org/t/p";
const POSTER_SIZE = "w500";
const BACKDROP_SIZE = "w1280";
const STILL_SIZE = "w300";

function buildImage(path: string | null, size: string): string | null {
  return path ? `${IMAGE_BASE}/${size}${path}` : null;
}

function deriveStatus(firstAirDate: string | null): string {
  if (!firstAirDate) return "UPCOMING";
  const today = new Date().toISOString().slice(0, 10);
  return firstAirDate <= today ? "RELEASED" : "UPCOMING";
}

function toSeriesCard(series: TmdbTvListItem): SeriesCard {
  return {
    id: series.id,
    title: series.name,
    posterImage: buildImage(series.poster_path, POSTER_SIZE) ?? "",
    backdropImage: buildImage(series.backdrop_path, BACKDROP_SIZE),
    firstAirDate: series.first_air_date || null,
    voteAverage: series.vote_average,
    overview: series.overview || null,
    seriesStatus: deriveStatus(series.first_air_date || null),
  };
}

// Exclui a temporada 0 (Especiais) e ordena por número.
function toSeasonList(series: TmdbTvDetail): SeasonMeta[] {
  return (series.seasons ?? [])
    .filter((s) => s.season_number > 0)
    .sort((a, b) => a.season_number - b.season_number)
    .map((s) => ({
      number: s.season_number,
      name: s.name,
      poster: buildImage(s.poster_path, POSTER_SIZE),
      episodeCount: s.episode_count,
      airDate: s.air_date || null,
    }));
}

function toSeriesDetail(series: TmdbTvDetail): SeriesDetail {
  const trailer = (series.videos?.results ?? []).find(
    (v) => v.site === "YouTube" && v.type === "Trailer"
  );

  const seasonList = toSeasonList(series);

  return {
    ...toSeriesCard(series),
    seasons: series.number_of_seasons,
    episodes: series.number_of_episodes,
    genres: series.genres.map((g) => g.name),
    tagline: series.tagline || null,
    airStatus: series.status || null,
    trailerKey: trailer?.key ?? null,
    watchProviders: toWatchProviders(series["watch/providers"]),
    seasonList,
    voteCount: series.vote_count,
  };
}

function toPageInfo(data: TmdbListResponse): SeriesPageInfo {
  return {
    total: data.total_results,
    currentPage: data.page,
    lastPage: data.total_pages,
    hasNextPage: data.page < data.total_pages,
  };
}

async function queryTmdb<T>(path: string, params: Record<string, unknown>, cached = true): Promise<T> {
  const config = { url: `${TMDB_URL}${path}`, params: { api_key: process.env.TMDB_API_KEY, language: "pt-BR", ...params } };
  return cached ? cachedRequest<T>(config, CACHE_TTL_MS) : httpRequest<T>(config);
}

export async function fetchPopularSeries(year: number, month: number | undefined, page = 1): Promise<SeriesListResult> {
  const mm = month ? String(month).padStart(2, "0") : "";
  const gte = month ? `${year}-${mm}-01` : `${year}-01-01`;
  const lte = month ? `${year}-${mm}-${new Date(year, month, 0).getDate()}` : `${year}-12-31`;
  const data = await queryTmdb<TmdbListResponse>("/discover/tv", {
    sort_by: "vote_count.desc",
    "first_air_date.gte": gte,
    "first_air_date.lte": lte,
    page,
  });
  return { series: data.results.map(toSeriesCard), pageInfo: toPageInfo(data) };
}

export async function searchSeries(searchQuery: string, page = 1): Promise<SeriesListResult> {
  const data = await queryTmdb<TmdbListResponse>("/search/tv", { query: searchQuery, page });
  return { series: data.results.map(toSeriesCard), pageInfo: toPageInfo(data) };
}

export async function fetchSeriesById(id: number): Promise<SeriesDetail> {
  const data = await queryTmdb<TmdbTvDetail>(`/tv/${id}`, {
    append_to_response: "videos,watch/providers",
  });
  return toSeriesDetail(data);
}

export async function fetchSeasonById(seriesId: number, seasonNumber: number): Promise<SeasonDetail> {
  const data = await queryTmdb<TmdbSeasonDetail>(`/tv/${seriesId}/season/${seasonNumber}`, {});
  return {
    seasonNumber: data.season_number,
    name: data.name,
    overview: data.overview || null,
    poster: buildImage(data.poster_path, POSTER_SIZE),
    airDate: data.air_date || null,
    episodeCount: data.episodes?.length ?? 0,
    episodes: (data.episodes ?? []).map((e) => ({
      episodeNumber: e.episode_number,
      name: e.name,
      overview: e.overview || null,
      airDate: e.air_date || null,
      runtime: e.runtime,
      still: buildImage(e.still_path, STILL_SIZE),
      voteAverage: e.vote_average,
    })),
  };
}

export interface SeriesSyncResult {
  title: string;
  posterImage: string | null;
  firstAirDate: string | null;
  seasons: number | null;
  episodes: number | null;
  seriesStatus: string;
  airStatus: string | null;
  nextAiringEpisode: { episode: number; airingAt: number; season: number } | null;
  lastAiredEpisode: { season: number; episode: number; airDate: string } | null;
  seasonList: SeasonMeta[];
  genres: string[];
  imdbId: string | null;
  watchProviders: WatchProvider[];
}

// O /tv/:id não traz imdb_id no corpo como o /movie/:id; vem em external_ids,
// anexado na mesma requisição. Sem cache pelo mesmo motivo do fetchMovieSyncData.
export async function fetchSeriesSyncData(id: number): Promise<SeriesSyncResult> {
  const data = await queryTmdb<TmdbTvDetail>(`/tv/${id}`, { append_to_response: "external_ids,watch/providers" }, false);
  const next = data.next_episode_to_air ?? null;
  const nextAiringEpisode =
    next && next.air_date
      ? {
          episode: next.episode_number,
          airingAt: Math.floor(new Date(`${next.air_date}T12:00:00Z`).getTime() / 1000),
          season: next.season_number,
        }
      : null;
  const last = data.last_episode_to_air ?? null;
  const lastAiredEpisode =
    last && last.air_date
      ? { season: last.season_number, episode: last.episode_number, airDate: last.air_date }
      : null;
  return {
    title: data.name,
    posterImage: buildImage(data.poster_path, POSTER_SIZE),
    firstAirDate: data.first_air_date || null,
    seasons: data.number_of_seasons,
    episodes: data.number_of_episodes,
    seriesStatus: deriveStatus(data.first_air_date || null),
    airStatus: data.status,
    nextAiringEpisode,
    lastAiredEpisode,
    seasonList: toSeasonList(data),
    genres: (data.genres ?? []).map((g) => g.name),
    imdbId: data.external_ids?.imdb_id || null,
    watchProviders: toWatchProviders(data["watch/providers"]),
  };
}

export async function findSeriesIdsByImdbId(imdbId: string): Promise<number[]> {
  const data = await queryTmdb<TmdbFindResponse>(`/find/${imdbId}`, { external_source: "imdb_id" });
  return (data.tv_results ?? []).map((series) => series.id);
}

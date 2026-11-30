import { findStaleSeries, updateSeriesSyncData, findDueSeriesEpisodes, markSeriesEpisodeNotified } from "../models/seriesLibraryModel.js";
import { chunk } from "../lib/chunk.js";
import { singleFlight } from "../lib/singleFlight.js";
import { isHttpNotFound } from "../lib/httpClient.js";
import { resolveMissingSeries } from "./tmdbMissingService.js";
import { fetchSeriesSyncData, type SeriesSyncResult } from "./tmdbSeriesService.js";
import { notifySeriesNewEpisode, notifySeriesFinished, notifyError } from "./notifyService.js";
import type { SeriesLibraryEntry } from "../types/seriesLibrary.js";

const ONGOING_TTL_HOURS = 12;
const ENDED_TTL_HOURS = 24 * 7;
const FINISHED_AIR_STATUS = ["Ended", "Canceled"];

// O TMDB é 1 requisição por série. Sem teto, um momento em que a biblioteca
// inteira fica stale de uma vez (base nova, ou uma coluna recém-adicionada que
// entra no findStaleSeries) dispararia tudo em paralelo e tomaria 429.
const REFRESH_CONCURRENCY = 10;

async function notifyDueEpisode(entry: SeriesLibraryEntry): Promise<void> {
  const pending = entry.nextAiringEpisode;
  if (!pending) return;
  if (pending.airingAt * 1000 > Date.now()) return;
  if (pending.episode <= (entry.lastNotifiedEpisode ?? 0)) return;
  await notifySeriesNewEpisode(entry, pending.episode, entry.episodes);
  await markSeriesEpisodeNotified(entry.tmdbId, pending.episode);
}

export async function detectAndNotify(old: SeriesLibraryEntry, fresh: SeriesSyncResult): Promise<void> {
  await notifyDueEpisode(old);

  const finishing =
    !fresh.nextAiringEpisode && fresh.airStatus != null && FINISHED_AIR_STATUS.includes(fresh.airStatus);
  if (finishing && old.nextAiringEpisode) {
    void notifySeriesFinished(old, fresh.episodes);
  }
}

export const refreshStaleSeries = singleFlight(doRefresh);

async function doRefresh(): Promise<void> {
  const stale = await findStaleSeries(ONGOING_TTL_HOURS, ENDED_TTL_HOURS);
  if (stale.length === 0) return;

  for (const batch of chunk(stale, REFRESH_CONCURRENCY)) {
    await Promise.all(
      batch.map(async (entry) => {
        try {
          await refreshSeries(entry);
        } catch (error) {
          await notifyError("seriesLibrarySyncService.refreshStaleSeries", error, { tmdbId: String(entry.tmdbId) });
        }
      })
    );
  }
}

// 404 não é falha do job: o TMDB apagou o id. Sem tratar, a linha nunca ganha
// synced_at e volta a cada tick disparando o mesmo erro.
async function refreshSeries(entry: SeriesLibraryEntry): Promise<void> {
  let fresh: SeriesSyncResult;
  try {
    fresh = await fetchSeriesSyncData(entry.tmdbId);
  } catch (error) {
    if (!isHttpNotFound(error)) throw error;
    await resolveMissingSeries(entry);
    return;
  }
  if (entry.syncedAt) await detectAndNotify(entry, fresh);
  await updateSeriesSyncData(entry.tmdbId, {
    title: fresh.title,
    posterImage: fresh.posterImage,
    firstAirDate: fresh.firstAirDate,
    seasons: fresh.seasons,
    episodes: fresh.episodes,
    seriesStatus: fresh.seriesStatus,
    airStatus: fresh.airStatus,
    nextAiringEpisode: fresh.nextAiringEpisode,
    lastAiredEpisode: fresh.lastAiredEpisode,
    seasonList: fresh.seasonList,
    genres: fresh.genres,
    imdbId: fresh.imdbId,
    watchProviders: fresh.watchProviders,
  });
}

export const notifyDueSeriesEpisodes = singleFlight(doNotifyDue);

async function doNotifyDue(): Promise<void> {
  const due = await findDueSeriesEpisodes();
  if (due.length === 0) return;

  await Promise.all(
    due.map(async (entry) => {
      try {
        await notifyDueEpisode(entry);
      } catch (error) {
        await notifyError("seriesLibrarySyncService.notifyDueSeriesEpisodes", error, { tmdbId: String(entry.tmdbId) });
      }
    })
  );
}

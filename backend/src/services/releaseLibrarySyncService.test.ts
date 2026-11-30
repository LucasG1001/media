import { describe, it, expect, vi, beforeEach } from "vitest";
import { AxiosError } from "axios";
import type { AxiosResponse } from "axios";
import type { MovieLibraryEntry } from "../types/movieLibrary.js";
import type { GameLibraryEntry } from "../types/gameLibrary.js";

vi.mock("../models/movieLibraryModel.js", () => ({
  findStaleMovies: vi.fn(),
  updateMovieSyncData: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("../models/gameLibraryModel.js", () => ({ findStaleGames: vi.fn(), updateGameSyncData: vi.fn() }));
vi.mock("../models/bookLibraryModel.js", () => ({ findStaleBooks: vi.fn(), updateBookSyncData: vi.fn() }));
vi.mock("../models/tmdbMissingModel.js", () => {
  const store = () => ({ markMissing: vi.fn().mockResolvedValue(undefined), repoint: vi.fn().mockResolvedValue(true) });
  return { movieMissingStore: store(), seriesMissingStore: store() };
});
vi.mock("./tmdbService.js", () => ({
  fetchMovieSyncData: vi.fn(),
  findMovieIdsByImdbId: vi.fn().mockResolvedValue([]),
  searchMovies: vi.fn().mockResolvedValue({ movies: [] }),
}));
vi.mock("./tmdbSeriesService.js", () => ({ findSeriesIdsByImdbId: vi.fn(), searchSeries: vi.fn() }));
vi.mock("./igdbService.js", () => ({ fetchGamesSyncData: vi.fn() }));
vi.mock("./hardcoverService.js", () => ({ fetchBooksSyncData: vi.fn() }));
vi.mock("./notifyService.js", () => ({
  notifyError: vi.fn().mockResolvedValue(undefined),
  notifyTmdbMissing: vi.fn().mockResolvedValue(undefined),
  notifyTmdbRelocated: vi.fn().mockResolvedValue(undefined),
}));

const { refreshStaleMovies, refreshStaleGames } = await import("./releaseLibrarySyncService.js");
const { findStaleMovies, updateMovieSyncData } = await import("../models/movieLibraryModel.js");
const { findStaleGames, updateGameSyncData } = await import("../models/gameLibraryModel.js");
const { movieMissingStore } = await import("../models/tmdbMissingModel.js");
const { fetchMovieSyncData } = await import("./tmdbService.js");
const { fetchGamesSyncData } = await import("./igdbService.js");
const { notifyError, notifyTmdbMissing } = await import("./notifyService.js");

function httpError(status: number): AxiosError {
  return new AxiosError(`Request failed with status code ${status}`, "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    data: {},
  } as AxiosResponse);
}

function makeMovie(overrides: Partial<MovieLibraryEntry> = {}): MovieLibraryEntry {
  return {
    id: "1",
    tmdbId: 1127274,
    title: "A Lenda de Aang: O Último Mestre do Ar",
    posterImage: null,
    status: "plan_to_watch",
    score: 0,
    releaseDate: null,
    runtime: 0,
    movieStatus: "UPCOMING",
    collectionId: 1136366,
    genres: ["Animação"],
    watchProviders: null,
    isCover: false,
    syncedAt: "2026-11-07T12:45:55Z",
    imdbId: null,
    tmdbMissingAt: null,
    notes: null,
    watchedAt: null,
    lastAccessAt: null,
    createdAt: "2026-07-22T04:10:08Z",
    updatedAt: "2026-07-22T04:10:08Z",
    ...overrides,
  };
}

const fresh = {
  title: "Avatar Aang: O Último Mestre do Ar",
  posterImage: null,
  releaseDate: "2026-07-24",
  runtime: 100,
  movieStatus: "RELEASED",
  genres: ["Animação"],
  imdbId: "tt18259538",
  watchProviders: [{ name: "Netflix", logo: "https://image.tmdb.org/t/p/w92/netflix.jpg" }],
};

describe("refreshStaleMovies", () => {
  beforeEach(() => vi.clearAllMocks());

  it("does not report an error when TMDB answers 404 for a removed movie", async () => {
    vi.mocked(findStaleMovies).mockResolvedValue([makeMovie()]);
    vi.mocked(fetchMovieSyncData).mockRejectedValue(httpError(404));

    await refreshStaleMovies();

    expect(notifyError).not.toHaveBeenCalled();
    expect(updateMovieSyncData).not.toHaveBeenCalled();
  });

  it("marks the removed movie as synced so it leaves the stale queue, and warns once", async () => {
    vi.mocked(findStaleMovies).mockResolvedValue([makeMovie()]);
    vi.mocked(fetchMovieSyncData).mockRejectedValue(httpError(404));

    await refreshStaleMovies();

    expect(movieMissingStore.markMissing).toHaveBeenCalledWith(1127274);
    expect(notifyTmdbMissing).toHaveBeenCalledTimes(1);
  });

  it("stays silent on later probes of a movie already known to be missing", async () => {
    vi.mocked(findStaleMovies).mockResolvedValue([makeMovie({ tmdbMissingAt: "2026-11-13T11:16:00Z" })]);
    vi.mocked(fetchMovieSyncData).mockRejectedValue(httpError(404));

    await refreshStaleMovies();

    expect(movieMissingStore.markMissing).toHaveBeenCalledWith(1127274);
    expect(notifyTmdbMissing).not.toHaveBeenCalled();
    expect(notifyError).not.toHaveBeenCalled();
  });

  it("still reports any other failure and leaves the row untouched", async () => {
    vi.mocked(findStaleMovies).mockResolvedValue([makeMovie()]);
    vi.mocked(fetchMovieSyncData).mockRejectedValue(httpError(500));

    await refreshStaleMovies();

    expect(notifyError).toHaveBeenCalledWith("releaseLibrarySyncService.refreshStaleMovies", expect.any(AxiosError), {
      tmdbId: "1127274",
    });
    expect(movieMissingStore.markMissing).not.toHaveBeenCalled();
  });

  it("keeps refreshing the rest of the batch when one movie is gone", async () => {
    vi.mocked(findStaleMovies).mockResolvedValue([makeMovie(), makeMovie({ id: "2", tmdbId: 980431 })]);
    vi.mocked(fetchMovieSyncData).mockImplementation(async (id) => {
      if (id === 1127274) throw httpError(404);
      return fresh;
    });

    await refreshStaleMovies();

    expect(updateMovieSyncData).toHaveBeenCalledTimes(1);
    expect(updateMovieSyncData).toHaveBeenCalledWith(980431, fresh);
  });
});

describe("refreshStaleGames", () => {
  beforeEach(() => vi.clearAllMocks());

  const game = { id: "g1", igdbId: 1942 } as GameLibraryEntry;
  const freshGame = {
    id: 1942,
    title: "The Witcher 3: Wild Hunt",
    backgroundImage: null,
    released: "2015-05-19",
    rating: 9.3,
    metacritic: 93,
    gameStatus: "RELEASED",
    storeSlugs: [],
    genres: ["Role-playing (RPG)"],
    platforms: ["PC (Microsoft Windows)", "PlayStation 5", "Nintendo Switch"],
  };

  // O filtro de Plataformas da biblioteca lê esta coluna, e é o job que a mantém.
  it("stores the platforms that come in the batch", async () => {
    vi.mocked(findStaleGames).mockResolvedValue([game]);
    vi.mocked(fetchGamesSyncData).mockResolvedValue(new Map([[1942, freshGame]]));

    await refreshStaleGames();

    expect(updateGameSyncData).toHaveBeenCalledWith(
      1942,
      expect.objectContaining({ platforms: ["PC (Microsoft Windows)", "PlayStation 5", "Nintendo Switch"] })
    );
  });

  it("leaves a game missing from IGDB untouched", async () => {
    vi.mocked(findStaleGames).mockResolvedValue([game]);
    vi.mocked(fetchGamesSyncData).mockResolvedValue(new Map());

    await refreshStaleGames();

    expect(updateGameSyncData).not.toHaveBeenCalled();
  });
});

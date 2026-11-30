import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../lib/httpClient.js", () => ({ cachedRequest: vi.fn(), httpRequest: vi.fn() }));

const { toWatchProviders } = await import("./tmdbWatchProviders.js");
const { fetchMovieSyncData } = await import("./tmdbService.js");
const { fetchSeriesSyncData } = await import("./tmdbSeriesService.js");
const { cachedRequest, httpRequest } = await import("../lib/httpClient.js");

const provider = (id: number, name: string, logo: string | null = `/${id}.jpg`) => ({
  provider_id: id,
  provider_name: name,
  logo_path: logo,
});

const payload = {
  results: {
    BR: {
      flatrate: [provider(8, "Netflix"), provider(307, "Globoplay", null)],
      rent: [provider(2, "Apple TV Store")],
    },
    US: { flatrate: [provider(15, "Hulu")] },
  },
};

const expected = [
  { name: "Netflix", logo: "https://image.tmdb.org/t/p/w92/8.jpg" },
  { name: "Globoplay", logo: null },
];

describe("toWatchProviders", () => {
  it("keeps only subscription offers in Brazil", () => {
    expect(toWatchProviders(payload)).toEqual(expected);
  });

  it("is empty when Brazil has no subscription offer", () => {
    expect(toWatchProviders(undefined)).toEqual([]);
    expect(toWatchProviders({ results: { US: { flatrate: [provider(15, "Hulu")] } } })).toEqual([]);
    expect(toWatchProviders({ results: { BR: {} } })).toEqual([]);
  });
});

// O refresh grava o mesmo "onde assistir" que o drawer mostra, na mesma requisição
// de sync, e sem passar pelo cache em memória (o watch/providers traz todos os países).
describe("sync fetchers", () => {
  beforeEach(() => vi.clearAllMocks());

  it("movie sync asks for watch providers and skips the cache", async () => {
    vi.mocked(httpRequest).mockResolvedValue({
      id: 1,
      title: "Ainda Estou Aqui",
      poster_path: null,
      release_date: "2024-11-07",
      runtime: 137,
      genres: [{ id: 18, name: "Drama" }],
      imdb_id: "tt14961016",
      "watch/providers": payload,
    });

    const result = await fetchMovieSyncData(1);

    expect(cachedRequest).not.toHaveBeenCalled();
    expect(vi.mocked(httpRequest).mock.calls[0][0].params).toMatchObject({ append_to_response: "watch/providers" });
    expect(result.watchProviders).toEqual(expected);
  });

  it("series sync asks for watch providers alongside the IMDb id and skips the cache", async () => {
    vi.mocked(httpRequest).mockResolvedValue({
      id: 2,
      name: "Ruptura",
      poster_path: null,
      first_air_date: "2022-02-17",
      number_of_seasons: 2,
      number_of_episodes: 19,
      status: "Returning Series",
      genres: [],
      seasons: [],
      external_ids: { imdb_id: "tt11280740" },
      "watch/providers": payload,
    });

    const result = await fetchSeriesSyncData(2);

    expect(cachedRequest).not.toHaveBeenCalled();
    expect(vi.mocked(httpRequest).mock.calls[0][0].params).toMatchObject({
      append_to_response: "external_ids,watch/providers",
    });
    expect(result.watchProviders).toEqual(expected);
    expect(result.imdbId).toBe("tt11280740");
  });

  it("sync writes an empty list, not null, when nothing streams in Brazil", async () => {
    vi.mocked(httpRequest).mockResolvedValue({
      id: 3,
      title: "Sem streaming",
      poster_path: null,
      release_date: "1950-01-01",
      runtime: 90,
      genres: [],
      imdb_id: null,
    });

    const result = await fetchMovieSyncData(3);

    expect(result.watchProviders).toEqual([]);
  });
});

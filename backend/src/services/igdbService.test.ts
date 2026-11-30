import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../lib/httpClient.js", () => ({ cachedRequest: vi.fn() }));
vi.mock("../lib/igdbAuth.js", () => ({
  getIgdbToken: vi.fn().mockResolvedValue("token"),
  getIgdbClientId: vi.fn().mockReturnValue("client"),
}));

const { fetchGamesSyncData, searchGames } = await import("./igdbService.js");
const { cachedRequest } = await import("../lib/httpClient.js");

// O card mostra um ícone por família de plataforma, no catálogo e na biblioteca;
// a loja ficou só no detalhe ("Onde comprar").
describe("game cards", () => {
  beforeEach(() => vi.clearAllMocks());

  it("bring the platforms instead of the store websites", async () => {
    vi.mocked(cachedRequest).mockResolvedValue([
      { id: 1942, name: "The Witcher 3", platforms: [{ name: "PC (Microsoft Windows)" }, { name: "Nintendo Switch" }] },
      { id: 7, name: "Sem plataforma conhecida" },
    ]);

    const { games } = await searchGames("witcher");

    const body = String(vi.mocked(cachedRequest).mock.calls[0][0].data);
    expect(body).toContain("platforms.name");
    expect(body).not.toContain("websites");
    expect(games.map((g) => g.platforms)).toEqual([["PC (Microsoft Windows)", "Nintendo Switch"], []]);
  });
});

describe("fetchGamesSyncData", () => {
  beforeEach(() => vi.clearAllMocks());

  // Plataformas vêm na mesma consulta em lote do refresh: o filtro da biblioteca
  // não custa requisição extra.
  it("returns the platforms of each game from the same batch query", async () => {
    vi.mocked(cachedRequest).mockResolvedValue([
      {
        id: 1942,
        name: "The Witcher 3: Wild Hunt",
        first_release_date: 1431993600,
        genres: [{ name: "Role-playing (RPG)" }],
        platforms: [{ name: "PC (Microsoft Windows)" }, { name: "PlayStation 5" }],
      },
      { id: 7, name: "Sem plataforma conhecida", first_release_date: 946684800 },
    ]);

    const result = await fetchGamesSyncData([1942, 7]);

    expect(cachedRequest).toHaveBeenCalledTimes(1);
    expect(String(vi.mocked(cachedRequest).mock.calls[0][0].data)).toContain("platforms.name");
    expect(result.get(1942)?.platforms).toEqual(["PC (Microsoft Windows)", "PlayStation 5"]);
    expect(result.get(1942)?.genres).toEqual(["Role-playing (RPG)"]);
    expect(result.get(7)?.platforms).toEqual([]);
  });
});

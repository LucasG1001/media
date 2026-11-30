import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../database/connection.js", () => ({ pool: { query: vi.fn() } }));

const { createLibraryModel } = await import("./createLibraryModel.js");
const { pool } = await import("../database/connection.js");

const model = createLibraryModel<Record<string, unknown>, Record<string, unknown>, Record<string, unknown>>({
  table: "movie_library",
  externalId: { column: "tmdb_id", field: "tmdbId" },
  fields: [
    { column: "title", field: "title" },
    { column: "status", field: "status", default: "plan_to_watch" },
    { column: "genres", field: "genres", default: null },
    { column: "watch_providers", field: "watchProviders", default: null, json: true },
  ],
  statusField: "status",
  completion: { column: "watched_at", field: "watchedAt", whenStatus: "watched" },
});

const providers = [{ name: "Netflix", logo: "https://image.tmdb.org/t/p/w92/netflix.jpg" }];

function lastParams(): unknown[] {
  const calls = vi.mocked(pool.query).mock.calls;
  return calls[calls.length - 1][1] as unknown[];
}

// O pg converte array JS em array do Postgres: numa coluna JSONB o valor tem de ir
// serializado, senão o UPDATE do drawer falha. TEXT[] (genres) segue como array.
describe("createLibraryModel json fields", () => {
  beforeEach(() => {
    vi.mocked(pool.query).mockReset();
    vi.mocked(pool.query).mockResolvedValue({ rows: [{ id: "1" }] } as never);
  });

  it("serializes a json field on update and leaves array columns alone", async () => {
    await model.update("1", { watchProviders: providers, genres: ["Drama"] });

    const params = lastParams();
    expect(params).toContain(JSON.stringify(providers));
    expect(params).toContainEqual(["Drama"]);
  });

  it("keeps null as null instead of the string 'null'", async () => {
    await model.update("1", { watchProviders: null });

    expect(lastParams()).toEqual([null, "1"]);
  });

  it("serializes a json field on create", async () => {
    await model.create({ tmdbId: 10, title: "X", watchProviders: providers });

    expect(lastParams()).toEqual([10, "X", "plan_to_watch", null, JSON.stringify(providers)]);
  });
});

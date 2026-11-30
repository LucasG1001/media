import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Request, Response } from "express";

const client = vi.hoisted(() => ({ query: vi.fn(), release: vi.fn() }));

vi.mock("../database/connection.js", () => ({
  pool: { connect: vi.fn().mockResolvedValue(client), query: vi.fn() },
}));
vi.mock("../services/notifyService.js", () => ({ notifyError: vi.fn().mockResolvedValue(undefined) }));

const { importAll } = await import("./backupController.js");

function response(): Response {
  const res = { json: vi.fn(), status: vi.fn() };
  res.status.mockReturnValue(res);
  return res as unknown as Response;
}

// Valor de cada coluna no INSERT de `table`, pela ordem da lista de colunas.
function insertedRows(table: string): Record<string, unknown>[] {
  return client.query.mock.calls
    .filter(([sql]) => typeof sql === "string" && sql.includes(`INSERT INTO ${table} (`))
    .map(([sql, values]) => {
      const cols = (sql as string).slice(sql.indexOf("(") + 1, sql.indexOf(")")).split(", ");
      return Object.fromEntries(cols.map((col, i) => [col, (values as unknown[])[i]]));
    });
}

describe("importAll", () => {
  beforeEach(() => {
    client.query.mockReset();
    client.query.mockResolvedValue({ rows: [] });
  });

  // NULL nas colunas JSONB é "nunca buscado": é o que faz o findStale* e os backfills
  // de boot puxarem a linha. O JSON 'null' passaria por valor conhecido e a linha
  // ficaria sem provedor até vencer o TTL — o caso de restaurar backup de antes da coluna.
  it("keeps a missing JSON value as SQL NULL, not the JSON 'null'", async () => {
    const res = response();
    await importAll({ body: { movies: [{ tmdbId: 1, title: "Backup antigo" }] } } as Request, res);

    const [row] = insertedRows("movie_library");
    expect(row.watch_providers).toBeNull();
    expect(res.json).toHaveBeenCalledWith({ imported: { movies: 1 } });
  });

  it("still serializes a JSON value that exists", async () => {
    const providers = [{ name: "Netflix", logo: null }];
    await importAll(
      { body: { series: [{ tmdbId: 2, title: "Ruptura", watchProviders: providers, seasonList: [] }] } } as Request,
      response()
    );

    const [row] = insertedRows("series_library");
    expect(row.watch_providers).toBe(JSON.stringify(providers));
    expect(row.season_list).toBe("[]");
    expect(row.season_states).toBeNull();
  });

  it("imports the game platforms as a plain array", async () => {
    await importAll(
      { body: { games: [{ igdbId: 3, title: "Hades", platforms: ["PC (Microsoft Windows)"] }] } } as Request,
      response()
    );

    expect(insertedRows("game_library")[0].platforms).toEqual(["PC (Microsoft Windows)"]);
  });
});

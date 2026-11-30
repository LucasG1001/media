// Parâmetro para coluna JSONB. Vai serializado porque o pg converteria array JS em
// array do Postgres; mas nulo continua NULL do SQL: as colunas usam NULL como "nunca
// buscado" (findStale*, backfills de boot), e o JSON 'null' passaria por valor conhecido.
export function jsonParam(value: unknown): string | null {
  return value == null ? null : JSON.stringify(value);
}

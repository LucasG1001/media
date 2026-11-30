import type { TmdbProvider, WatchProvider } from "../types/movie.js";

const LOGO_BASE = "https://image.tmdb.org/t/p/w92";
const WATCH_REGION = "BR";

export interface TmdbWatchProviders {
  results?: Record<string, { flatrate?: TmdbProvider[] }>;
}

// Só assinatura (flatrate) no Brasil: é o "onde assistir" do drawer, do card e do
// filtro da biblioteca, que precisam concordar. Aluguel e compra encheriam a lista
// de lojas.
export function toWatchProviders(payload: TmdbWatchProviders | undefined): WatchProvider[] {
  return (payload?.results?.[WATCH_REGION]?.flatrate ?? []).map((p) => ({
    name: p.provider_name,
    logo: p.logo_path ? `${LOGO_BASE}${p.logo_path}` : null,
  }));
}

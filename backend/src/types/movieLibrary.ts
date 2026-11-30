import type { WatchProvider } from "./movie.js";

export type MovieLibraryStatus = "plan_to_watch" | "watched" | "rewatching" | "dropped";

export interface MovieLibraryEntry {
  genres: string[] | null;
  // Onde assistir (TMDB, BR, só assinatura); NULL = nunca buscado, [] = em nenhuma.
  watchProviders: WatchProvider[] | null;
  id: string;
  tmdbId: number;
  title: string;
  posterImage: string | null;
  status: MovieLibraryStatus;
  score: number;
  releaseDate: string | null;
  runtime: number | null;
  movieStatus: string;
  collectionId: number | null;
  isCover: boolean;
  syncedAt: string | null;
  imdbId: string | null;
  // Primeiro 404 do TMDB para este id; NULL = o item existe lá.
  tmdbMissingAt: string | null;
  notes: string | null;
  watchedAt: string | null;
  lastAccessAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateMovieLibraryEntry {
  genres?: string[] | null;
  watchProviders?: WatchProvider[] | null;
  tmdbId: number;
  title: string;
  posterImage?: string | null;
  status?: MovieLibraryStatus;
  score?: number;
  releaseDate?: string | null;
  runtime?: number | null;
  movieStatus?: string;
  collectionId?: number | null;
}

export interface UpdateMovieLibraryEntry {
  genres?: string[] | null;
  watchProviders?: WatchProvider[] | null;
  title?: string;
  posterImage?: string | null;
  status?: MovieLibraryStatus;
  score?: number;
  releaseDate?: string | null;
  runtime?: number | null;
  movieStatus?: string;
  notes?: string | null;
}

export interface MovieSyncData {
  genres: string[];
  watchProviders: WatchProvider[];
  title: string;
  posterImage: string | null;
  releaseDate: string | null;
  runtime: number | null;
  movieStatus: string;
  imdbId: string | null;
}

export interface MovieLibraryRow {
  genres: string[] | null;
  watch_providers: WatchProvider[] | null;
  id: string;
  tmdb_id: number;
  title: string;
  poster_image: string | null;
  status: MovieLibraryStatus;
  score: string;
  release_date: string | null;
  runtime: number | null;
  movie_status: string;
  collection_id: number | null;
  is_cover: boolean;
  synced_at: string | null;
  imdb_id: string | null;
  tmdb_missing_at: string | null;
  notes: string | null;
  watched_at: string | null;
  last_access_at: string | null;
  created_at: string;
  updated_at: string;
}

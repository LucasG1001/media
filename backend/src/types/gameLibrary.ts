export type GameLibraryStatus = "plan_to_play" | "beaten" | "replaying" | "dropped";

export interface GameLibraryEntry {
  genres: string[] | null;
  id: string;
  igdbId: number;
  title: string;
  backgroundImage: string | null;
  status: GameLibraryStatus;
  score: number;
  released: string | null;
  metacritic: number | null;
  gameStatus: string;
  collectionId: number | null;
  isCover: boolean;
  gameModes: string[] | null;
  // Plataformas da IGDB (PC, PS5…); NULL = nunca buscado, [] = nenhuma conhecida.
  platforms: string[] | null;
  syncedAt: string | null;
  notes: string | null;
  finishedAt: string | null;
  lastAccessAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateGameLibraryEntry {
  genres?: string[] | null;
  igdbId: number;
  title: string;
  backgroundImage?: string | null;
  status?: GameLibraryStatus;
  score?: number;
  released?: string | null;
  metacritic?: number | null;
  gameStatus?: string;
  collectionId?: number | null;
  gameModes?: string[] | null;
  platforms?: string[] | null;
}

export interface UpdateGameLibraryEntry {
  genres?: string[] | null;
  title?: string;
  backgroundImage?: string | null;
  status?: GameLibraryStatus;
  score?: number;
  released?: string | null;
  metacritic?: number | null;
  gameStatus?: string;
  platforms?: string[] | null;
  notes?: string | null;
}

export interface GameSyncData {
  genres: string[];
  platforms: string[];
  title: string;
  backgroundImage: string | null;
  released: string | null;
  metacritic: number | null;
  gameStatus: string;
}

export interface GameLibraryRow {
  genres: string[] | null;
  id: string;
  igdb_id: number;
  title: string;
  background_image: string | null;
  status: GameLibraryStatus;
  score: string;
  released: string | null;
  metacritic: number | null;
  game_status: string;
  collection_id: number | null;
  is_cover: boolean;
  game_modes: string[] | null;
  platforms: string[] | null;
  synced_at: string | null;
  notes: string | null;
  finished_at: string | null;
  last_access_at: string | null;
  created_at: string;
  updated_at: string;
}

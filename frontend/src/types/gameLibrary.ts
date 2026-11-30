export type GameLibraryStatus = "plan_to_play" | "beaten" | "replaying" | "dropped";

export interface GameLibraryEntry {
  genres?: string[] | null;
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
  // Plataformas da IGDB (PC, PS5…); null = ainda não sincronizado.
  platforms?: string[] | null;
  syncedAt: string | null;
  notes: string | null;
  finishedAt: string | null;
  lastAccessAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type GameMode = "singleplayer" | "multiplayer" | "coop" | "split_screen" | "mmo" | "battle_royale";

export const GAME_MODE_LABELS: Record<GameMode, string> = {
  singleplayer: "Um jogador",
  multiplayer: "Multiplayer",
  coop: "Cooperativo",
  split_screen: "Tela dividida",
  mmo: "MMO",
  battle_royale: "Battle Royale",
};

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

export const GAME_LIBRARY_STATUS_LABELS: Record<GameLibraryStatus, string> = {
  plan_to_play: "Pretendo Jogar",
  beaten: "Zerado",
  replaying: "Rejogando",
  dropped: "Abandonado",
};

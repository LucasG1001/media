import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { gameCardConfig, movieCardConfig, seasonCardConfig } from "./cards";
import { providerGlyph } from "./providerGlyphs";
import { proxied } from "../utils/imageUrl";
import type { MovieCard } from "../types/movie";
import type { GameCard } from "../types/game";
import type { SeasonMember } from "../utils/seasonGroups";

const logo = (name: string) => `https://image.tmdb.org/t/p/w92/${encodeURIComponent(name)}.jpg`;
const provider = (name: string) => ({ name, logo: logo(name) });

const movie: MovieCard = {
  id: 1,
  title: "Ainda Estou Aqui",
  posterImage: "",
  backdropImage: null,
  releaseDate: "2024-11-07",
  voteAverage: null,
  overview: null,
  movieStatus: "RELEASED",
};

const season: SeasonMember = {
  id: "s1-1",
  kind: "season",
  tmdbId: 1,
  seasonNumber: 1,
  title: "Temporada 1",
  poster: null,
  score: 0,
  status: "plan_to_watch",
  airDate: "2022-02-17",
  episodeCount: 9,
  notes: null,
  lastAccessAt: null,
};

const game: GameCard = {
  id: 1942,
  title: "The Witcher 3: Wild Hunt",
  backgroundImage: null,
  released: "2015-05-19",
  rating: null,
  metacritic: null,
  gameStatus: "RELEASED",
  platforms: [],
};

const srcOf = (alt: string) => screen.getByAltText(alt).getAttribute("src");

describe("onde assistir no card", () => {
  afterEach(cleanup);

  it("mostra até 3 ícones no card de filme, um por serviço", () => {
    render(
      <>
        {movieCardConfig.renderMeta({
          ...movie,
          watchProviders: [
            provider("Netflix"),
            provider("Netflix Standard with Ads"),
            provider("Globoplay"),
            provider("Disney Plus"),
            provider("Max"),
          ],
        })}
      </>
    );
    expect(screen.getAllByRole("img").map((img) => img.getAttribute("alt"))).toEqual([
      "Netflix",
      "Globoplay",
      "Disney Plus",
    ]);
  });

  // O logo do TMDB é um quadrado colorido com o nome escrito, ilegível em 16 px; o ícone
  // da AniList é o mesmo que o card de anime usa.
  it("usa o ícone da AniList quando o serviço tem um, e o logo do TMDB quando não", () => {
    render(<>{movieCardConfig.renderMeta({ ...movie, watchProviders: [provider("Netflix"), provider("Globoplay")] })}</>);
    expect(srcOf("Netflix")).toBe(proxied(providerGlyph("Netflix")));
    expect(srcOf("Globoplay")).toBe(proxied(logo("Globoplay")));
  });

  it("cai no logo do TMDB se o ícone da AniList não carregar", () => {
    render(<>{movieCardConfig.renderMeta({ ...movie, watchProviders: [provider("Netflix")] })}</>);
    fireEvent.error(screen.getByAltText("Netflix"));
    expect(srcOf("Netflix")).toBe(proxied(logo("Netflix")));
  });

  // O catálogo do TMDB não traz provedor: o card de lá fica como era.
  it("não mostra nada sem provedor", () => {
    render(<>{movieCardConfig.renderMeta(movie)}</>);
    expect(screen.queryAllByRole("img")).toHaveLength(0);
    expect(screen.getByText("2024")).toBeTruthy();
  });

  it("mostra os ícones da série no card da temporada", () => {
    render(<>{seasonCardConfig.renderMeta({ ...season, watchProviders: [provider("Apple TV")] })}</>);
    expect(srcOf("Apple TV")).toBe(proxied(providerGlyph("Apple TV")));
    expect(screen.getByText("9 eps")).toBeTruthy();
  });
});

describe("plataformas no card de jogo", () => {
  afterEach(cleanup);

  it("mostra um ícone por família, até 4, na ordem do card", () => {
    render(
      <>
        {gameCardConfig.renderMeta({
          ...game,
          platforms: ["Linux", "PlayStation 4", "PlayStation 5", "Nintendo Switch", "Xbox One", "PC (Microsoft Windows)"],
        })}
      </>
    );
    expect(screen.getAllByRole("img").map((icon) => icon.getAttribute("aria-label"))).toEqual([
      "PC",
      "PlayStation",
      "Xbox",
      "Nintendo",
    ]);
  });

  it("não mostra nada sem plataforma conhecida", () => {
    render(<>{gameCardConfig.renderMeta({ ...game, platforms: ["Google Stadia"] })}</>);
    expect(screen.queryAllByRole("img")).toHaveLength(0);
    expect(screen.getByText("2015")).toBeTruthy();
  });
});

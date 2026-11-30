import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { movieCardConfig, seasonCardConfig } from "./cards";
import type { MovieCard } from "../types/movie";
import type { SeasonMember } from "../utils/seasonGroups";

const provider = (name: string) => ({ name, logo: `https://image.tmdb.org/t/p/w92/${name}.jpg` });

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

describe("onde assistir no card", () => {
  afterEach(cleanup);

  it("mostra até 3 logos no card de filme, um por serviço", () => {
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

  // O catálogo do TMDB não traz provedor: o card de lá fica como era.
  it("não mostra nada sem provedor", () => {
    render(<>{movieCardConfig.renderMeta(movie)}</>);
    expect(screen.queryAllByRole("img")).toHaveLength(0);
    expect(screen.getByText("2024")).toBeTruthy();
  });

  it("mostra os logos da série no card da temporada", () => {
    render(<>{seasonCardConfig.renderMeta({ ...season, watchProviders: [provider("Apple TV")] })}</>);
    expect(screen.getByAltText("Apple TV")).toBeTruthy();
    expect(screen.getByText("9 eps")).toBeTruthy();
  });
});

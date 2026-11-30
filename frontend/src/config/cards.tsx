import type { ReactNode } from "react";
import type { AnimeCard } from "../types/anime";
import type { MovieCard, WatchProvider } from "../types/movie";
import type { SeriesCard } from "../types/series";
import type { BookCard } from "../types/book";
import type { GameCard } from "../types/game";
import type { SeasonMember } from "../utils/seasonGroups";
import type { MediaCardConfig } from "../components/MediaCard/MediaCard";
import { PlatformGlyph } from "../components/MediaCard/PlatformIcons";
import cardStyles from "../components/MediaCard/MediaCard.module.css";
import { CoverImage } from "../components/CoverImage/CoverImage";
import { platformFamilies, providerKey, uniqueProviders } from "../utils/platformFacets";
import { providerGlyph } from "./providerGlyphs";

const MAX_CARD_PROVIDERS = 3;
const MAX_CARD_PLATFORMS = 4;

// Onde assistir no card de filmes e séries, com o mesmo ícone branco do anime quando o
// serviço tem um; sem ícone (ou se ele falhar), o logo do TMDB. Só existe na biblioteca:
// as listagens do catálogo do TMDB não trazem provedor.
function providerIcons(providers: WatchProvider[] | null | undefined): ReactNode {
  const shown = uniqueProviders(providers ?? []).slice(0, MAX_CARD_PROVIDERS);
  if (shown.length === 0) return null;
  return (
    <div className={cardStyles.streamingIcons}>
      {shown.map((p) => {
        const name = providerKey(p.name);
        const glyph = providerGlyph(p.name);
        const logo = <CoverImage className={cardStyles.streamingIcon} src={p.logo} alt={name} title={name} />;
        return (
          <CoverImage
            key={name}
            className={cardStyles.streamingIcon}
            src={glyph ?? p.logo}
            alt={name}
            title={name}
            fallback={glyph ? logo : null}
          />
        );
      })}
    </div>
  );
}

// Um ícone por família (PS4 e PS5 são um PlayStation só), no catálogo e na biblioteca.
function platformIcons(platforms: string[] | null | undefined): ReactNode {
  const families = platformFamilies(platforms).slice(0, MAX_CARD_PLATFORMS);
  if (families.length === 0) return null;
  return (
    <div className={cardStyles.platformIcons}>
      {families.map((family) => (
        <PlatformGlyph key={family} family={family} className={cardStyles.platformIcon} />
      ))}
    </div>
  );
}

function scoreColorFn(high: number, mid: number): (score: number) => string {
  return (score) => {
    if (score >= high) return "var(--color-score-high)";
    if (score >= mid) return "var(--color-score-mid)";
    return "var(--color-score-low)";
  };
}

function catalogStatusColor(status: string | undefined): string {
  switch (status) {
    case "plan_to_watch":
    case "plan_to_read":
    case "plan_to_play":
      return "var(--color-text-secondary)";
    case "watched":
    case "read":
    case "beaten":
      return "var(--color-success)";
    case "rewatching":
    case "rereading":
    case "replaying":
      return "var(--color-info)";
    case "dropped":
      return "var(--color-error)";
    default:
      return "var(--color-text-secondary)";
  }
}

export const animeCardConfig: MediaCardConfig<AnimeCard> = {
  getTitle: (a) => a.title,
  getImage: (a) => a.coverImage,
  getStatusBadge: (a) => {
    switch (a.status) {
      case "RELEASING": return { label: "Em exibição", tone: "green" };
      case "FINISHED": return { label: "Finalizado", tone: "blue" };
      case "NOT_YET_RELEASED": return { label: "Em breve", tone: "orange" };
      default: return { label: a.status, tone: "blue" };
    }
  },
  getScore: (a) => a.averageScore ?? null,
  formatScore: (s) => (s / 10).toFixed(1),
  scoreColor: scoreColorFn(75, 50),
  libraryStatusColor: catalogStatusColor,
  renderMeta: (a) =>
    a.seasonYear || a.streamingLinks.length > 0 ? (
      <div className={cardStyles.bottomRow}>
        {a.seasonYear ? <span className={cardStyles.year}>{a.seasonYear}</span> : <span />}
        {a.streamingLinks.length > 0 && (
          <div className={cardStyles.streamingIcons}>
            {a.streamingLinks.slice(0, 3).map((link) => (
              <CoverImage
                key={link.site}
                className={cardStyles.streamingIcon}
                src={link.icon}
                alt={link.site}
                title={link.site}
              />
            ))}
          </div>
        )}
      </div>
    ) : null,
};

export const movieCardConfig: MediaCardConfig<MovieCard> = {
  getTitle: (m) => m.title,
  getImage: (m) => m.posterImage,
  placeholderEmoji: "🎬",
  getStatusBadge: (m) =>
    m.movieStatus === "UPCOMING"
      ? { label: "Em breve", tone: "orange" }
      : { label: "Lançado", tone: "blue" },
  getScore: (m) => m.voteAverage ?? null,
  formatScore: (s) => s.toFixed(1),
  scoreColor: scoreColorFn(7.5, 5),
  libraryStatusColor: catalogStatusColor,
  renderMeta: (m) => (
    <div className={cardStyles.meta}>
      <span className={cardStyles.year}>{m.releaseDate ? m.releaseDate.slice(0, 4) : "—"}</span>
      {providerIcons(m.watchProviders)}
    </div>
  ),
};

export const seriesCardConfig: MediaCardConfig<SeriesCard> = {
  getTitle: (s) => s.title,
  getImage: (s) => s.posterImage,
  placeholderEmoji: "📺",
  getStatusBadge: (s) =>
    s.seriesStatus === "UPCOMING"
      ? { label: "Em breve", tone: "orange" }
      : { label: "No ar", tone: "green" },
  getScore: (s) => s.voteAverage ?? null,
  formatScore: (s) => s.toFixed(1),
  scoreColor: scoreColorFn(7.5, 5),
  libraryStatusColor: catalogStatusColor,
  renderMeta: (s) => (
    <div className={cardStyles.meta}>
      <span className={cardStyles.year}>{s.firstAirDate ? s.firstAirDate.slice(0, 4) : "—"}</span>
    </div>
  ),
};

// Card da "coleção de temporadas": serve tanto a capa (série) quanto cada
// temporada — ambos são SeasonMember com poster/title/score.
export const seasonCardConfig: MediaCardConfig<SeasonMember> = {
  getTitle: (m) => m.title,
  getImage: (m) => m.poster,
  placeholderEmoji: "📺",
  getScore: (m) => m.score || null,
  formatScore: (s) => s.toFixed(1),
  scoreColor: scoreColorFn(7.5, 5),
  libraryStatusColor: catalogStatusColor,
  renderMeta: (m) => (
    <div className={cardStyles.meta}>
      <span className={cardStyles.year}>
        {m.episodeCount != null ? `${m.episodeCount} ep${m.episodeCount === 1 ? "" : "s"}` : m.airDate ? m.airDate.slice(0, 4) : "—"}
      </span>
      {providerIcons(m.watchProviders)}
    </div>
  ),
};

export const bookCardConfig: MediaCardConfig<BookCard> = {
  getTitle: (b) => b.title,
  getImage: (b) => b.coverImage,
  placeholderEmoji: "📚",
  coverAspect: "3 / 4.6",
  getStatusBadge: (b) =>
    b.bookStatus === "UPCOMING"
      ? { label: "Em breve", tone: "orange" }
      : { label: "Lançado", tone: "blue" },
  getScore: (b) => b.averageRating ?? null,
  formatScore: (s) => s.toFixed(1),
  // A nota da Hardcover é 0–5, não 0–10 como as outras mídias.
  scoreColor: scoreColorFn(4, 2.5),
  libraryStatusColor: catalogStatusColor,
  renderMeta: (b) => (
    <div className={cardStyles.meta}>
      <span className={cardStyles.author}>{b.authors.length > 0 ? b.authors.join(", ") : "—"}</span>
      <span className={cardStyles.year}>{b.releaseYear ?? b.publishedDate?.slice(0, 4) ?? "—"}</span>
    </div>
  ),
};

export const gameCardConfig: MediaCardConfig<GameCard> = {
  getTitle: (g) => g.title,
  getImage: (g) => g.backgroundImage,
  placeholderEmoji: "🎮",
  getStatusBadge: (g) =>
    g.gameStatus === "UPCOMING"
      ? { label: "Em breve", tone: "orange" }
      : { label: "Lançado", tone: "green" },
  getScore: (g) => g.rating ?? null,
  formatScore: (s) => s.toFixed(1),
  scoreColor: scoreColorFn(7.5, 5),
  libraryStatusColor: catalogStatusColor,
  renderMeta: (g) => (
    <div className={cardStyles.meta}>
      <span className={cardStyles.year}>{g.released ? g.released.slice(0, 4) : "—"}</span>
      {platformIcons(g.platforms)}
    </div>
  ),
};

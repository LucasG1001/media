import type { GenreOption } from "./genreFacets";
import type { WatchProvider } from "../types/movie";

// OU entre as plataformas marcadas: basta o item estar em uma delas ("assino Netflix
// e Prime"). Item sem dado (null = ainda não sincronizado) só passa sem marcação.
export function hasAnyPlatform(platforms: string[] | null | undefined, selected: string[]): boolean {
  if (selected.length === 0) return true;
  if (!platforms) return false;
  return platforms.some((p) => selected.includes(p));
}

// Contadas sobre os itens que já passam nos outros grupos (gêneros inclusive), mas não
// na própria seleção: sendo OU, marcar uma plataforma não pode zerar as outras. As
// marcadas ficam sempre, para poderem ser desmarcadas.
export function buildPlatformOptions<T>(
  items: T[],
  selected: string[],
  getPlatforms: (item: T) => string[] | null | undefined,
  labels: Record<string, string> = {}
): GenreOption[] {
  const counts = new Map<string, number>(selected.map((p) => [p, 0]));
  for (const item of items) {
    for (const p of new Set(getPlatforms(item) ?? [])) counts.set(p, (counts.get(p) ?? 0) + 1);
  }
  return [...counts]
    .map(([value, count]) => ({ value, label: labels[value] ?? value, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "pt-BR"));
}

// O TMDB lista como provedor à parte o plano com anúncios e o canal revendido por outra
// loja (Amazon, Apple TV), mas o catálogo é o do serviço principal — e é ele que quem
// filtra "onde assistir" assina.
const PROVIDER_VARIANT = /\s+(?:(?:standard|basic)\s+)?with\s+ads$|\s+(?:amazon|apple\s+tv)\s+channel$/i;

const PROVIDER_ALIASES: Record<string, string> = {
  "Paramount+": "Paramount Plus",
};

export function providerKey(name: string): string {
  const base = name.trim().replace(PROVIDER_VARIANT, "").trim();
  return PROVIDER_ALIASES[base] ?? base;
}

export function providerNames(providers: WatchProvider[] | null | undefined): string[] | null {
  if (!providers) return null;
  return [...new Set(providers.map((p) => providerKey(p.name)))];
}

// Um logo por serviço no card: a variante com anúncios repetiria o mesmo logo.
export function uniqueProviders(providers: WatchProvider[]): WatchProvider[] {
  const seen = new Set<string>();
  return providers.filter((p) => {
    const key = providerKey(p.name);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function sameProviders(a: WatchProvider[] | null | undefined, b: WatchProvider[]): boolean {
  return a != null && a.length === b.length && a.every((p, i) => p.name === b[i].name && p.logo === b[i].logo);
}

// A AniList repete o site quando há mais de um canal nele (dois "YouTube", por exemplo).
export function animePlatforms(links: { site: string }[]): string[] {
  return [...new Set(links.map((l) => l.site))];
}

// Nomes da IGDB; fora do mapa aparecem crus.
export const GAME_PLATFORM_LABELS: Record<string, string> = {
  "PC (Microsoft Windows)": "PC",
  "Web browser": "Navegador",
};

export type PlatformFamily = "pc" | "playstation" | "xbox" | "nintendo" | "apple" | "android" | "linux";

// Família de cada plataforma da IGDB, na ordem em que o card as mostra (PC e consoles
// antes de celular). O card mostra a família, não a geração: PS4 e PS5 são um ícone só.
// Plataforma fora da lista (Stadia, Arcade, Sega, VR…) fica sem ícone.
const PLATFORM_FAMILY_RULES: [PlatformFamily, RegExp][] = [
  ["pc", /^(PC \(Microsoft Windows\)|DOS)$/],
  ["playstation", /^PlayStation/],
  ["xbox", /^Xbox/],
  ["nintendo", /^(Nintendo|New Nintendo|Wii|Game Boy|Family Computer|Super Famicom|Super Nintendo|Virtual Boy)/],
  ["apple", /^(Mac|iOS)$/],
  ["android", /^Android$/],
  ["linux", /^Linux$/],
];

export const PLATFORM_FAMILY_LABELS: Record<PlatformFamily, string> = {
  pc: "PC",
  playstation: "PlayStation",
  xbox: "Xbox",
  nintendo: "Nintendo",
  apple: "Apple",
  android: "Android",
  linux: "Linux",
};

export function platformFamilies(platforms: string[] | null | undefined): PlatformFamily[] {
  const found = new Set<PlatformFamily>();
  for (const name of platforms ?? []) {
    const rule = PLATFORM_FAMILY_RULES.find(([, pattern]) => pattern.test(name));
    if (rule) found.add(rule[0]);
  }
  return PLATFORM_FAMILY_RULES.map(([family]) => family).filter((family) => found.has(family));
}

import { describe, it, expect } from "vitest";
import {
  GAME_PLATFORM_LABELS,
  animePlatforms,
  buildPlatformOptions,
  hasAnyPlatform,
  platformFamilies,
  providerKey,
  providerNames,
  sameProviders,
  uniqueProviders,
} from "./platformFacets";

const items = [
  { id: 1, platforms: ["Netflix", "Amazon Prime Video"] },
  { id: 2, platforms: ["Netflix"] },
  { id: 3, platforms: ["Crunchyroll"] },
  { id: 4, platforms: [] },
  { id: 5, platforms: null },
];
const get = (i: (typeof items)[number]) => i.platforms;

describe("hasAnyPlatform", () => {
  it("passa tudo sem seleção, inclusive item ainda não sincronizado", () => {
    expect(hasAnyPlatform(null, [])).toBe(true);
    expect(hasAnyPlatform([], [])).toBe(true);
  });

  // "Assino Netflix e Prime": basta estar em uma delas.
  it("basta estar em uma das marcadas (OU)", () => {
    expect(hasAnyPlatform(["Amazon Prime Video"], ["Netflix", "Amazon Prime Video"])).toBe(true);
    expect(hasAnyPlatform(["Crunchyroll"], ["Netflix", "Amazon Prime Video"])).toBe(false);
  });

  it("item sem dado ou fora de qualquer plataforma some quando há marcação", () => {
    expect(hasAnyPlatform(null, ["Netflix"])).toBe(false);
    expect(hasAnyPlatform([], ["Netflix"])).toBe(false);
  });
});

describe("buildPlatformOptions", () => {
  it("lista todas com contagem, maior primeiro", () => {
    expect(buildPlatformOptions(items, [], get).map((o) => [o.value, o.count])).toEqual([
      ["Netflix", 2],
      ["Amazon Prime Video", 1],
      ["Crunchyroll", 1],
    ]);
  });

  // Ao contrário de Gêneros (E), marcar uma plataforma não esconde as outras: a
  // seleção é uma união, e as outras opções continuam somando a ela.
  it("não encolhe pela própria seleção", () => {
    const opts = buildPlatformOptions(items, ["Crunchyroll"], get);
    expect(opts.map((o) => o.value)).toEqual(["Netflix", "Amazon Prime Video", "Crunchyroll"]);
  });

  it("mantém a marcada mesmo sem nenhum item restante", () => {
    expect(buildPlatformOptions([items[1]], ["Crunchyroll"], get)).toEqual([
      { value: "Netflix", label: "Netflix", count: 1 },
      { value: "Crunchyroll", label: "Crunchyroll", count: 0 },
    ]);
  });

  it("conta o item uma vez só e aplica rótulos", () => {
    const opts = buildPlatformOptions(
      [{ platforms: ["PC (Microsoft Windows)", "PC (Microsoft Windows)"] }],
      [],
      (i) => i.platforms,
      GAME_PLATFORM_LABELS
    );
    expect(opts).toEqual([{ value: "PC (Microsoft Windows)", label: "PC", count: 1 }]);
  });
});

describe("provedores do TMDB", () => {
  // O TMDB lista o plano com anúncios e o canal revendido como provedores à parte,
  // mas o catálogo é o do serviço principal.
  it("providerKey junta variantes com o serviço principal", () => {
    expect(providerKey("Netflix Standard with Ads")).toBe("Netflix");
    expect(providerKey("Netflix basic with Ads")).toBe("Netflix");
    expect(providerKey("Amazon Prime Video with Ads")).toBe("Amazon Prime Video");
    expect(providerKey("Max Amazon Channel")).toBe("Max");
    expect(providerKey("Paramount Plus Apple TV Channel ")).toBe("Paramount Plus");
    expect(providerKey("Paramount+ Amazon Channel")).toBe("Paramount Plus");
  });

  it("providerKey não mexe no nome de serviço próprio", () => {
    expect(providerKey("Amazon Prime Video")).toBe("Amazon Prime Video");
    expect(providerKey("Apple TV")).toBe("Apple TV");
    expect(providerKey("Claro tv+")).toBe("Claro tv+");
  });

  const netflix = { name: "Netflix", logo: "n.jpg" };
  const netflixAds = { name: "Netflix Standard with Ads", logo: "n-ads.jpg" };
  const globoplay = { name: "Globoplay", logo: null };

  it("providerNames dá uma chave por serviço e preserva o null", () => {
    expect(providerNames([netflix, netflixAds, globoplay])).toEqual(["Netflix", "Globoplay"]);
    expect(providerNames([])).toEqual([]);
    expect(providerNames(null)).toBeNull();
  });

  it("uniqueProviders deixa um logo por serviço, o primeiro", () => {
    expect(uniqueProviders([netflix, netflixAds, globoplay])).toEqual([netflix, globoplay]);
  });

  it("sameProviders compara nome e logo, em ordem, e trata null", () => {
    expect(sameProviders([netflix, globoplay], [netflix, globoplay])).toBe(true);
    expect(sameProviders([globoplay, netflix], [netflix, globoplay])).toBe(false);
    expect(sameProviders([{ ...netflix, logo: "outro.jpg" }], [netflix])).toBe(false);
    expect(sameProviders(null, [])).toBe(false);
  });
});

describe("platformFamilies", () => {
  // O card mostra a família, não a geração: PS4 e PS5 são um ícone só.
  it("junta gerações e segue a ordem do card (PC e consoles antes de celular)", () => {
    expect(
      platformFamilies([
        "Android",
        "PlayStation 5",
        "Nintendo Switch",
        "PlayStation 4",
        "Xbox Series X|S",
        "PC (Microsoft Windows)",
      ])
    ).toEqual(["pc", "playstation", "xbox", "nintendo", "android"]);
  });

  it("reconhece os nomes da IGDB de cada família", () => {
    expect(platformFamilies(["Wii U", "Game Boy Advance", "New Nintendo 3DS", "Super Nintendo Entertainment System"])).toEqual([
      "nintendo",
    ]);
    expect(platformFamilies(["PlayStation Vita", "PlayStation VR2"])).toEqual(["playstation"]);
    expect(platformFamilies(["Mac", "iOS", "Linux", "DOS"])).toEqual(["pc", "apple", "linux"]);
  });

  it("plataforma sem família conhecida fica sem ícone", () => {
    expect(platformFamilies(["Google Stadia", "Arcade", "Web browser"])).toEqual([]);
    expect(platformFamilies(null)).toEqual([]);
  });
});

describe("animePlatforms", () => {
  // A AniList repete o site quando há mais de um canal nele.
  it("deixa cada site uma vez", () => {
    expect(animePlatforms([{ site: "YouTube" }, { site: "Crunchyroll" }, { site: "YouTube" }])).toEqual([
      "YouTube",
      "Crunchyroll",
    ]);
  });
});

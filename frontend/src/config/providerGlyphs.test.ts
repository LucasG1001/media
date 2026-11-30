import { describe, it, expect } from "vitest";
import { providerGlyph } from "./providerGlyphs";

const NETFLIX = "https://s4.anilist.co/file/anilistcdn/link/icon/10-rVGPom8RCiwH.png";
const MAX = "https://s4.anilist.co/file/anilistcdn/link/icon/211-S2C1vx1Ex5N7.png";

describe("providerGlyph", () => {
  it("usa o ícone branco da AniList, o mesmo dos cards de anime", () => {
    expect(providerGlyph("Netflix")).toBe(NETFLIX);
  });

  // A chave é a do filtro: plano com anúncios e canal revendido são o mesmo serviço.
  it("vale para as variantes do TMDB e para os nomes de antes e depois do rebatismo", () => {
    expect(providerGlyph("Netflix Standard with Ads")).toBe(NETFLIX);
    expect(providerGlyph("Max Amazon Channel")).toBe(MAX);
    expect(providerGlyph("HBO Max")).toBe(MAX);
    expect(providerGlyph("Apple TV Plus")).toBe(providerGlyph("Apple TV"));
    expect(providerGlyph("Amazon Prime Video with Ads")).toBe(providerGlyph("Amazon Prime Video"));
  });

  it("serviço sem ícone na AniList fica sem (o card cai no logo do TMDB)", () => {
    expect(providerGlyph("Globoplay")).toBeNull();
    expect(providerGlyph("Paramount Plus")).toBeNull();
  });
});

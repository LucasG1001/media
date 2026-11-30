import { providerKey } from "../utils/platformFacets";

const ANILIST_ICON = "https://s4.anilist.co/file/anilistcdn/link/icon";

// Ícone branco que a AniList desenha para cada serviço — o mesmo dos cards de anime.
// O TMDB só tem o logo quadrado colorido com o nome escrito, ilegível em 16 px. A chave
// é a do providerKey (plano com anúncios e canal revendido já juntados ao serviço) e
// cobre os nomes antigo e novo de quem foi rebatizado (Max/HBO Max, Apple TV Plus/Apple TV).
const GLYPHS: Record<string, string> = {
  Netflix: `${ANILIST_ICON}/10-rVGPom8RCiwH.png`,
  "Amazon Prime Video": `${ANILIST_ICON}/21-bDoNIomehkOx.png`,
  "Prime Video": `${ANILIST_ICON}/21-bDoNIomehkOx.png`,
  "Disney Plus": `${ANILIST_ICON}/118-mphNAqNDTvhO.png`,
  Max: `${ANILIST_ICON}/211-S2C1vx1Ex5N7.png`,
  "HBO Max": `${ANILIST_ICON}/211-S2C1vx1Ex5N7.png`,
  "Apple TV": `${ANILIST_ICON}/250-KOBkCoAzo6lU.png`,
  "Apple TV Plus": `${ANILIST_ICON}/250-KOBkCoAzo6lU.png`,
  Crunchyroll: `${ANILIST_ICON}/5-AWN2pVlluCOO.png`,
  "Star Plus": `${ANILIST_ICON}/210-7I8TiOqOL5Vz.png`,
  YouTube: `${ANILIST_ICON}/13-ZwR1Xwgtyrwa.png`,
  "YouTube Premium": `${ANILIST_ICON}/13-ZwR1Xwgtyrwa.png`,
  "Tubi TV": `${ANILIST_ICON}/30-RoKDJtmAVpZK.png`,
};

// null = sem ícone próprio (Globoplay, Paramount+, MUBI…): o card usa o logo do TMDB.
export function providerGlyph(name: string): string | null {
  return GLYPHS[providerKey(name)] ?? null;
}

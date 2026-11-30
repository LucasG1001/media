# Componentes compartilhados (frontend)

Props, slots de inversão de controle e comportamento de painel dos componentes que todas as páginas
de mídia reusam. Consulte antes de mexer em `MediaCard`, `MediaGrid`, `FranchiseGrid`,
`LibraryModalBase`, `LibraryControls`, `CoverImage`, `NotesBlock` ou `Sidebar`.

Config visual por mídia (cores, ícones, labels de status) fica em **`config/cards.tsx`**.

---

## 1. Catálogo — `MediaCard` / `MediaGrid`

Card e grade da aba de catálogo (resultado de busca na API externa). O mesmo `MediaCard` é reusado
na biblioteca, dentro do `FranchiseGrid` — as props que mudam seu comportamento lá
(`isCollectionCover`, chip de último acesso) estão em `docs/frontend-colecoes.md`.

O rodapé do card (`renderMeta` em `config/cards.tsx`) mostra onde assistir/jogar:

- **anime**: até 3 ícones dos `streamingLinks` da AniList (catálogo e biblioteca) — glifos brancos
  que a AniList desenha por serviço.
- **filmes e séries**: até 3, um por serviço (`uniqueProviders`), **só na biblioteca** — as listagens
  do catálogo do TMDB não trazem provedor, e buscá-lo custaria 1 requisição por card. O logo do TMDB
  é um quadrado colorido com o nome escrito, ilegível em 16 px, então `config/providerGlyphs.ts` troca
  pelo **mesmo glifo da AniList** quando o serviço tem um (Netflix, Prime Video, Disney+, Max, Apple
  TV+, Crunchyroll…; chave = `providerKey`). Sem glifo (Globoplay, Paramount+, MUBI…) ou se ele não
  carregar (`fallback` do `CoverImage`), fica o logo do TMDB. Em séries, capa e temporadas mostram os
  da série.
- **jogos**: até 4 ícones de **plataforma**, um por família (`platformFamilies`: PS4 e PS5 viram um
  PlayStation só), no catálogo e na biblioteca — o mesmo dado do filtro Plataformas. Os SVGs (Material
  Design Icons, Apache-2.0) ficam embutidos em `MediaCard/PlatformIcons.tsx`, não numa CDN, para
  aparecerem offline. A loja não vai mais no card: fica no "Onde comprar" do drawer.

## 2. Biblioteca — `FranchiseGrid`

Biblioteca agrupada por franquia/coleção, com seleção em lote só de **status** (`SelectionBar`).
Os slots que existiam para o YouTube antigo (`renderExpansion`, `extraActions`, formar/renomear
grupo) foram removidos junto com as coleções e tags dele.

## 3. Imagem — `CoverImage`

**Todo `<img>` de dado dinâmico passa por aqui — nunca renderize `<img>` cru para URL de terceiro.**
Ele faz duas coisas que o `<img>` não fazia:

1. aplica `utils/imageUrl.ts` (`proxied`), desviando a URL da CDN para `/api/img`, que serve a imagem
   do disco da VPS (é o que dá capa offline);
2. trata **`onError`** caindo no `fallback`. O placeholder antigo só cobria `src == null`, então
   falha de rede deixava o ícone de imagem quebrada do navegador na tela.

Props: `src`, `alt`, `className`, `fallback` (nó do placeholder), `eager` (troca o `loading="lazy"`
padrão, para capa/banner acima da dobra) e `title`. Guarda a **URL** que falhou, não um booleano, para
o erro se desfazer sozinho quando o item muda — os drawers reaproveitam a instância entre itens.
Ver `docs/offline.md`.

## 4. `LibraryModalBase`

Seletor de status derivado do mapa de labels de cada mídia + linha opcional `lastAccess` — "Última
vez assistido/jogado" em data relativa, escondida quando nunca houve acesso. Não há botão de
"consumir de novo": revisitar é o status de revisita (Reassistindo/Rejogando/Relendo), e a data
avança ao voltar dele para o concluído (regras de `last_access_at` no `CLAUDE.md`).

## 5. `LibraryControls`

Barra de biblioteca: busca + botões Filtros/Ordenação com painel que é bottom-sheet no mobile e
popover ancorado no desktop + chip de contagem; dirigido por config `filterGroups`/`sort`, cada página
monta a config do seu estado.

O gatilho da **Ordenação é dividido** (`onIconClick` do `ControlPopover`): o ícone **inverte a
direção** — é ele que a mostra — e o rótulo abre o painel; são dois botões irmãos porque `<button>`
dentro de `<button>` é inválido, mas sem divisor visual (parece uma pílula só). Inverter =
reselecionar o critério ativo, que é o que o `useSingleSort` já trata como troca de direção.

O ícone do **Filtros fica roxo** enquanto houver filtro ativo (`iconActive`).

As opções de filtro ficam em **grade** (`.filterOptions`), não em `flex-wrap`: com rótulos de
larguras diferentes o wrap desalinhava as linhas; rótulo longo trunca com reticências e o texto
inteiro vai no `title`; o grupo de opções em si é o `FilterCheckboxGroup` — `layout="grid"`
(default) alinha as colunas, `layout="wrap"` põe uma opção do lado da outra e quebra a linha, para
rótulos curtos; `count` por opção; grupo com mais de 12 opções rola dentro de si, porque o painel
não tem teto de altura.

Uma **única busca de opções** fica no topo do painel, abaixo do "Limpar tudo", e filtra **todos** os
grupos de uma vez (aparece a partir de 10 opções somando os grupos; grupo sem casamento sai inteiro).

O painel tem `panelWidth`: `"wide"` fixa no teto de 560 px, `"fit"` cresce com o conteúdo até esse
teto — `max-content`, porque o painel é absoluto dentro do botão e o shrink-to-fit resolveria pela
largura dele.

O slot **`trailing`** põe um controle da página ao lado de Filtros/Ordenação. Quem usa são as
bibliotecas com visão de detalhe (anime, filmes, séries, jogos), com o `LibraryViewToggle`
(Grade | Detalhe) — ver `docs/frontend-visao-detalhe.md`.

**`compact`** é a barra dentro do painel da visão de detalhe: uma linha só, a busca com o resto da
largura, Filtros e Ordenação como botões de ícone (`compact`/`compactLabel` do `ControlPopover` — o
rótulo vira nome acessível e `title`) e **sem a contagem**. Os painéis são os mesmos, mas ancorados à
**direita** (`.panelEnd`, só no desktop — no celular continuam bottom-sheet), porque a barra fica
encostada na borda direita da tela. Não há o gatilho dividido: a Ordenação é um botão só e a direção
se inverte reescolhendo o critério ativo no painel.

## 6. `NotesBlock`

Bloco de anotação livre no fim do `content` dos drawers: textarea auto-grow com autosave por
debounce de 1 s + flush no unmount, já que fechar o drawer desmonta antes do timer. Quem monta o
bloco (e por que ele leva `key` por item) está em `docs/frontend-drawers.md`.

## 7. Navegação — `Sidebar`

No **desktop** é uma barra superior fixa (hambúrguer + logo) e um menu que fica **fechado por
padrão**: o hambúrguer o abre já com rótulos, deslizando **por cima** do conteúdo com fundo
escurecido — o conteúdo nunca é empurrado e não existe estado "recolhido" (só ícones). Fecha pelo
hambúrguer, clique no fundo, `Escape` (`useDismiss`) ou ao escolher um item. O estado é interno do
componente e **não é persistido**: toda carga começa fechada.

- O par hambúrguer + logo (`Brand`) é renderizado **duas vezes**, na barra e no cabeçalho do menu, na
  mesma posição — é o que faz o botão "não sair do lugar" com o menu por cima. Fechado, o menu é
  `inert` (fora do foco e da árvore de acessibilidade); ao abrir o foco vai para dentro dele e, ao
  fechar, volta para o hambúrguer da barra.
- **`--topbar-height`** (56 px; **0 no celular**, via media query no `:root`) é o que o conteúdo e
  todo `position: sticky` de topo descontam — `OfflineBanner` e o painel do `YoutubeWatch` hoje.
  Sticky novo no topo usa o token em vez de `top: 0`, senão fica embaixo da barra.
- **`--page-padding`** (16 px, o mesmo recuo lateral da barra) é a margem de toda página, no desktop
  e no celular. Página nova usa o token no `.page` em vez de um `--spacing-*` próprio.
- No **celular** (≤768 px) nada disso aparece: a navegação é a barra inferior + seletor de mídia.

### Cabeçalho da página na barra — `TopbarSlot`

O espaço à direita do logo é das páginas: quem envolve o próprio cabeçalho em
`<TopbarSlot inlineClassName={...}>` tem o conteúdo renderizado **dentro da barra** (portal), e a
página ganha a altura dessa linha. Hoje vão para lá as **abas** das cinco mídias com catálogo (o
`TabNav`, com `plain` — a barra já é a caixa) e o **campo de link** do YouTube.

- O elemento do slot é registrado pelo `Sidebar` num contexto (`TopbarSlotProvider`, em estado e não
  em ref: a página precisa renderizar de novo quando ele aparece).
- **No celular o conteúdo fica na página**, no lugar em que foi escrito, dentro de um `div` com
  `inlineClassName` (o espaçamento da linha). A decisão é em JS (`hooks/useIsMobile`, o mesmo corte
  de 768 px do CSS), porque é sobre **onde** renderizar — esconder por CSS deixaria o cabeçalho
  dentro de uma barra `display: none`. Sem provider (teste isolado) vale o mesmo.
- Só o cabeçalho sobe. O que é de uma aba (seletor de temporada, busca do catálogo,
  `LibraryControls`) continua na página, e Tier List/Início/Configurações não usam o slot.

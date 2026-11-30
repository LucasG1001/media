# Sincronização de dados

Como os dados da biblioteca são mantidos atualizados em relação às APIs externas: o que roda,
quando roda, o que cada coisa grava e quanto tende a demorar.

O app é de usuário único e **offline-first para leitura**: dois dos jobs abaixo (`warmupImages` e
`backfillDetailCache`) existem só para que a biblioteca continue completa com as APIs externas fora
ou sem rede — o desenho está em [offline.md](offline.md). Nada aqui exige ação manual — tudo é agendado no
`backend/src/server.ts` e roda dentro do processo do Express (não há worker separado nem cron do
sistema operacional).

---

## 1. Visão geral

| Quando | O que roda | Mídias | Bate em API externa? |
|---|---|---|---|
| Boot + a cada 30 min | `runSyncTick` — refresh das entradas "stale" | Anime, Séries, Filmes, Jogos, Livros, YouTube | Sim |
| Boot + a cada 30 min | `notifyDueSeriesEpisodes` | Séries | Não (só banco + Telegram) |
| Boot + a cada 30 min | `backfillDetailCache` — preenche `detail_cache` | Anime, Filmes, Séries, Jogos, Livros | Sim, só se houver linha pendente |
| Boot + a cada 30 min | `warmupImages` — baixa capas faltantes e poda o cache | Todas | Sim (só as CDNs de imagem) |
| Diário 04:00 | `refreshCollections` — sync de coleções | Anime, Filmes, Jogos, Livros | Sim |
| Boot + diário 09:00 | `notifyDueReleases` | Filmes, Jogos, Livros | Não (só banco + Telegram) |
| Boot (one-shot) | `backfillGameModes` | Jogos | Sim, só se houver linha pendente |
| Boot (one-shot) | `backfillSeriesSeasons` | Séries | Sim, só se houver linha pendente |
| Boot (one-shot) | `backfillReleaseDates` | Anime, Séries | Sim, só se houver linha pendente |
| Ao abrir o drawer | `handle*Load` na página | Todas | Sim (detalhe do item) |

O **YouTube** (músicas e vídeos) entra só para manter visualizações, título e miniatura em dia
(§2.10) — ele não tem lançamento para acompanhar. Livros
entraram junto com a migração para a Hardcover: livro **tem** data de lançamento futura de verdade
(a série traz volume anunciado para anos à frente) e título/capa que envelhecem como qualquer outro.

Três caminhos escrevem dados vindos de API na biblioteca:

1. **Criação** — ao adicionar o item, os dados do card já vêm preenchidos.
2. **Drawer** — abrir o item na UI compara os campos e atualiza se algo mudou.
3. **Jobs** — o assunto deste documento.

O invariante é que **o job grava o mesmo conjunto de campos que o drawer grava**. O drawer é um
atalho, não a única forma de o dado sair do lugar. Antes isso não valia, e por isso título e capa
envelheciam indefinidamente em item que você nunca abria.

**Listar a biblioteca nunca espera sincronização.** Os seis `GET /api/*-library` só fazem
`findAll`. O de anime já teve um `await refreshStaleEntries()` — o que fazia a página de Anime, e o
Dashboard junto, travar numa ida à AniList com rate limiter de 2 s. Endpoint de leitura devolve o
que está no banco; atualizar é responsabilidade do job.

---

## 2. `runSyncTick` — boot e a cada 30 min

Dispara seis jobs independentes, sem esperar um pelo outro. Todos são `singleFlight`: se uma
execução ainda estiver rodando quando o próximo tick chegar, a nova chamada devolve a mesma
promessa em vez de começar de novo. Uma execução lenta atrasa, nunca empilha.

Roda também na subida do processo — sem isso, um restart deixava toda a sincronização parada por
meia hora.

### 2.1 Anime — `refreshStaleEntries`

`services/librarySyncService.ts` · API: AniList (GraphQL)

**Quem entra:** `libraryModel.findStale(1, 168)`

```
synced_at IS NULL
OR genres IS NULL
OR (anime_status != 'FINISHED'  AND synced_at < agora - 1h)
OR (anime_status  = 'FINISHED'  AND synced_at < agora - 7 dias)
```

TTL de **1 hora** para anime em exibição (é o que ganha episódio novo) e **7 dias** para
finalizado. Note que aqui, diferente das outras mídias, **anime abandonado também é
sincronizado** — ver §8.

**Como roda:** lotes de 50 ids, **um lote por consulta**, sequencial. Cada lote tem `try/catch`
próprio: falha transitória num lote não descarta o que os outros já trouxeram.

**O que grava:** `title`, `cover_image`, `format`, `total_episodes`, `anime_status`, `season_year`,
`next_airing_episode`, `streaming_links`, `end_date`, `genres`, `synced_at`. O `streaming_links` é
o que alimenta o filtro "Onde assistir" da biblioteca de anime — sem coluna própria.

**O que notifica:** episódio novo (`notifyNewEpisode`) e anime finalizado (`notifyAnimeFinished`).
Só para linha que já tenha `synced_at` — no primeiro sync não há com o que comparar — e nunca para
abandonado.

### 2.2 Séries — `refreshStaleSeries`

`services/seriesLibrarySyncService.ts` · API: TMDB

Roda **depois** do `notifyDueSeriesEpisodes` (encadeado com `.then`), para que a notificação de
episódio use o estado anterior antes de ele ser sobrescrito.

**Quem entra:** `findStaleSeries(12, 168)`

```
status != 'dropped' AND (
  synced_at IS NULL
  OR (tmdb_missing_at IS NULL AND (air_status IS NULL OR genres IS NULL OR watch_providers IS NULL))
  OR (next_airing_episode IS NOT NULL AND synced_at < agora - 12h)
  OR (next_airing_episode IS NULL     AND synced_at < agora - 7 dias)
)
```

TTL de **12 horas** para série com episódio agendado e **7 dias** para as demais. O
`air_status IS NULL`, o `genres IS NULL` e o `watch_providers IS NULL` são backfill de coluna: cada
série entra uma vez e sai. Série apagada do TMDB (`tmdb_missing_at`) fica fora deles, porque para
ela não há saída — ver §2.9.

**Como roda:** lotes de **10 em paralelo**, 1 requisição TMDB (`/tv/:id`, com
`append_to_response=external_ids,watch/providers` para trazer o `imdb_id` e onde assistir) por
série, **sem cache** (ver §2.3). O teto existe
porque o TMDB não tem endpoint em lote e há momentos em que a biblioteca inteira fica stale de uma
vez — foi exatamente o que o `air_status IS NULL` provocou quando foi adicionado.

**O que grava:** `title`, `poster_image`, `first_air_date`, `seasons`, `episodes`, `series_status`,
`air_status`, `next_airing_episode`, `season_list`, `genres`, `watch_providers`, `imdb_id`,
`synced_at` — e zera `tmdb_missing_at`.

`season_list` é atualizado a cada refresh, então **temporada nova aparece sozinha**. O
`season_states` (seu status/nota por temporada) nunca é tocado.

**O que notifica:** episódio novo e série finalizada (`airStatus` em `Ended`/`Canceled` sem próximo
episódio).

### 2.3 Filmes — `refreshStaleMovies`

`services/releaseLibrarySyncService.ts` · API: TMDB

**Quem entra:** `findStaleMovies(12, 168, 100)`

```
status != 'dropped' AND (
  synced_at IS NULL
  OR (tmdb_missing_at IS NULL AND (genres IS NULL OR watch_providers IS NULL))
  OR (movie_status  = 'UPCOMING' AND synced_at < agora - 12h)
  OR (movie_status != 'UPCOMING' AND synced_at < agora - 7 dias)
)
ORDER BY synced_at ASC NULLS FIRST
LIMIT 100
```

Filme não tem episódio para acompanhar: o que envelhece é a **data de lançamento** (adiamento),
o título e a capa. Por isso o TTL curto vale só para quem ainda não lançou.

**Como roda:** lotes de **10 em paralelo**, 1 requisição TMDB por filme (`/movie/:id`, com
`append_to_response=watch/providers`), com teto de **100 por
execução**. O teto espalha o primeiro backfill: uma biblioteca de 500 filmes leva ~2h30 (100 a cada
30 min) para completar a primeira volta. Depois disso o volume por execução cai para quase nada.

**Passa sem cache**, como os livros (§2.5), e o mesmo vale para séries: o `watch/providers` traz as
ofertas de **todos os países** (dezenas de KB por título), e o cache em memória nunca despeja (§9.3)
— cada item da biblioteca ficaria residente nele. De quebra o refresh deixa de gravar resposta de até
1 h atrás (§9.2).

**O que grava:** `title`, `poster_image`, `release_date`, `runtime`, `movie_status`, `genres`,
`watch_providers`, `imdb_id`, `synced_at` — e zera `tmdb_missing_at`.

`watch_providers` é o mesmo "onde assistir" do drawer: só assinatura (`flatrate`) no Brasil, no
formato `[{name, logo}]` (`services/tmdbWatchProviders.ts`, usado pelo detalhe e pelos dois sync).
Alimenta o logo no card e o filtro "Onde assistir" da biblioteca.

**O que notifica:** nada. Aviso de lançamento é do job das 09:00 (§4). Filme apagado do TMDB tem
tratamento próprio — ver §2.9.

### 2.4 Jogos — `refreshStaleGames`

`services/releaseLibrarySyncService.ts` · API: IGDB

**Quem entra:** `findStaleGames(12, 168)` — mesma lógica dos filmes, **sem teto por execução**; o
backfill de coluna é `genres IS NULL OR platforms IS NULL`.

**Como roda:** lotes de 200 ids, **um lote por consulta** (`where id = (...)`). A IGDB aceita
consulta em lote, então a biblioteca inteira cabe em poucas requisições e não precisa de
fatiamento por execução.

Jogo que não voltar na resposta (removido da IGDB) é pulado — a linha fica como está.

**O que grava:** `title`, `background_image`, `released`, `metacritic`, `game_status`, `genres`,
`platforms`, `synced_at`. `platforms` (PC, PS5…, nomes da IGDB) vem no mesmo lote (`platforms.name`
no `SYNC_FIELDS`) e alimenta o filtro "Plataformas" e os ícones do card da biblioteca.

`game_modes` **não** entra aqui: é preenchido na criação, pelo controller. O backfill de boot
(§5) existe só para as linhas antigas.

### 2.5 Livros — `refreshStaleBooks`

`services/releaseLibrarySyncService.ts` · API: Hardcover

**Quem entra:** `findStaleBooks(12, 168)` — mesma lógica dos jogos, **sem teto por execução**, porque
a Hardcover aceita consulta em lote (`where: { id: { _in: [...] } }`).

**Como roda:** lotes de 200 ids, um lote por consulta, com o `try/catch` **dentro** do loop de lote.
Livro que não voltar na resposta (removido da Hardcover) é pulado — a linha fica como está.

**Passa sem cache**, de propósito: o `cachedRequest` chaveia por `{method,url,params,data}` e o
conjunto de ids que o `findStaleBooks` devolve é determinístico, então com o TTL de 1 h o tick
seguinte reescreveria valores idênticos e só bumparia `synced_at` — um no-op silencioso na primeira
hora. É a única chamada da Hardcover que passa `cached = false`.

**O que grava:** `title`, `cover_image` (as duas com `COALESCE(NULLIF(...))`), `published_date`,
`page_count`, `book_status`, `genres`, `synced_at`.

`collection_id`, `series_name` e `series_position` **não** entram aqui: são `readonly` no model e só
a descoberta de série as escreve. A série em destaque de um livro pode ser outra que não a coleção
em que ele está (um Mistborn cuja `featured` é "The Cosmere", de 42 livros), então gravar a posição
a partir do próprio livro embaralharia a ordem da expansão de uma coleção correta.

`book_status` sai de `deriveBookStatus`, que **não** é o `deriveStatus` do TMDB: data nula na
Hardcover significa "não se sabe" (e o livro em geral é antigo), não "sem data marcada", então cai
no ano de lançamento e só depois em `RELEASED`. Copiar o do TMDB badgearia clássico sem data como
"Em breve" e o prenderia no TTL de 12 h para sempre.

### 2.6 `notifyDueSeriesEpisodes`

Não bate em API externa. Varre `series_library` por episódio cujo `airingAt` já passou e que ainda
não foi notificado (`next_airing_episode->>'episode' > last_notified_episode`), manda ao Telegram e
marca `last_notified_episode`.

Existe separado do refresh porque o episódio pode estrear entre dois refreshes: o TTL de 12 h é
grande demais para servir de relógio de notificação.

### 2.7 `backfillDetailCache` — cache do detalhe (todas as cinco mídias com catálogo)

`services/detailCacheBackfillService.ts`. Preenche `detail_cache` de quem ainda não tem, para o
drawer abrir inteiro com a API externa fora. Não é um `findStale*`: a query é própria
(`detail_cache IS NULL`, ou `'{}'` — tentativa que falhou — mais velho que 7 dias), justamente porque
pendurar coluna nova num `findStale*` tornaria a biblioteca inteira stale de uma vez.

Teto de **50 por mídia** e **10 em anime** (o limiter da AniList é global ao processo — um lote grande
aqui atrasaria a busca do catálogo). Concorrência 5, `try/catch` por item. Falha carimba
`detail_cached_at`, então a linha não segura a fila indefinidamente. Grava apenas `detail_cache` e
`detail_cached_at`, ambos `readonly` no model.

### 2.8 `warmupImages` — cache de capas em disco

`services/imageWarmupService.ts`. Baixa para o disco da VPS toda capa que a biblioteca referencia e
ainda não está em cache, e depois poda o que não é mais referenciado. Concorrência 6, teto de 300 por
execução, `try/catch` por item; URL que falhou não é retentada dentro de 24 h. Não escreve em nenhuma
tabela de mídia — só em `image_cache` e no filesystem.

O detalhe (allowlist de host, dedupe de download, por que o prune precisa da janela de `last_hit_at`)
está em [offline.md](offline.md).

---

### 2.9 Item apagado do TMDB (404) — filmes e séries

`services/tmdbMissingService.ts` · chamado pelos refreshes de §2.2 e §2.3

O TMDB apaga ids sem redirecionar: duplicata mesclada em outro id, ou placeholder removido (o caso
que motivou isto foi um "Untitled … Film 2" que entrou pelo sync de coleções e depois sumiu junto
com a coleção). O `/movie/:id` e o `/tv/:id` passam a responder 404 para sempre.

**404 não é erro do job.** Sem tratamento a linha nunca ganha `synced_at`, volta em todo tick e
dispara o mesmo `notifyError` a cada 30 min. O refresh desvia o 404 (`isHttpNotFound`) para o
`resolveMissing*`; qualquer outro status continua indo para o `notifyError`.

**A linha nunca é removida** — o que entrou na biblioteca fica. O que acontece, em ordem:

1. **Tem `imdb_id`** → `/find/{imdb_id}?external_source=imdb_id`. Se devolver **um único** id
   diferente, `repoint` troca só o `tmdb_id` (status, nota, anotação e coleção intactos), zera
   `synced_at` e `detail_cache` para os jobs rebuscarem pelo id novo, e avisa (`tmdb-id-alterado`).
   Se o id novo **já é outra linha** da biblioteca, nada é trocado e o aviso diz isso.
2. **Sem troca** → `markMissing` grava `synced_at = NOW()` e `tmdb_missing_at` (só no primeiro 404).
   A linha sai da fila e volta pelo TTL normal; cada nova sondagem repete o passo 1, então um id
   novo que apareça depois ainda é pego. Se o TMDB restaurar o id, o sync normal zera
   `tmdb_missing_at`.
3. **Aviso único** (`tmdb-item-removido`), só quando `tmdb_missing_at` ainda era `NULL`. Sem
   `imdb_id`, tenta um palpite por busca de título: aceita só **um** resultado com título
   (normalizado) e data idênticos, e **apenas sugere** — título e data iguais ainda podem ser outro
   filme, então troca automática é exclusiva do `imdb_id`.

`imdb_id` é gravado pelo próprio refresh (zero requisição extra) e **não** entra no `findStale*`:
há título sem `imdb_id` no TMDB, a condição não teria saída. Preenche sozinho conforme cada linha
vence o TTL — até lá, item que sumir só tem o palpite por título.

Efeitos colaterais tratados no mesmo pacote: o `serveDetail` responde o `detail_cache` **sem**
`notifyError` quando a falha é 404 (senão cada abertura do drawer avisaria); o sync de coleções não
usa item com `tmdb_missing_at` como semente (§3); o backfill de `last_aired_episode` ignora 404.

Jogos e livros não passam por aqui: IGDB e Hardcover respondem em lote e o item removido
simplesmente não volta (§2.4, §2.5) — sem erro, mas a linha continua stale e é pedida em todo tick.

### 2.10 YouTube — `refreshStaleYoutube`

`services/youtubeLibrarySyncService.ts` · API: YouTube Data API (`videos.list`)

**Quem entra:** `findStaleVideoIds(24)` — `synced_at` nulo ou mais velho que 24 h, fora os
`removed`, **músicas e vídeos igualmente**. Não há TTL curto: não há lançamento para acompanhar, o
que envelhece é a contagem de visualizações. **Sem teto por execução**, porque o `videos.list` aceita 50 ids por requisição.

**Como roda:** lotes de 50 (`fetchVideosByIds`), `try/catch` **dentro** do loop de lote. Custa
**1 unidade de cota por lote** (a cota padrão é 10 000/dia). **Passa sem cache**, pelo mesmo motivo
dos livros: o conjunto de ids é determinístico. Sem `YOUTUBE_API_KEY` o job sai antes de consultar o
banco — relatar a mesma falta de chave a cada tick só faria ruído.

**O que grava:** `title`, `thumbnail`, `channel_title` (as três com `COALESCE(NULLIF(...))`),
`duration_seconds`, `view_count` (`NULLIF(..., 0)`: o YouTube omite o bloco quando a estatística é
oculta e o mapper devolve 0), `description`, `synced_at`. **Não toca `updated_at`** — o `findAll`
ordena por ele e um refresh de fundo não pode reordenar a biblioteca. `channel_thumbnail` fica de
fora: o avatar viria de outro endpoint (`channels.list`), uma segunda chamada por lote.

**Vídeo que não volta na resposta** (apagado ou privado) só ganha `synced_at` (`markVideosSynced`); os
dados ficam como estão e a linha nunca é removida. Sem marcar, ela ficaria stale para sempre e
voltaria em todo tick. Quem mostra que o vídeo não toca mais é o player (ver
`docs/frontend-youtube.md`).

---

## 3. Sync de coleções — diário, 04:00

`services/collectionSyncService.ts` · APIs: AniList, TMDB, IGDB, Hardcover

Roda anime → filmes → jogos → livros, **em sequência**. Não roda no boot.

**O que faz:** para cada coleção que tenha **ao menos um item concluído** (`watched`/`beaten`/`read`, ou em revisita: `rewatching`/`replaying`/`rereading`),
descobre os membros que faltam e adiciona como "planejo", notificando cada um. É assim que
sequência/OVA/filme novo de uma franquia que você terminou aparece sozinho na biblioteca.

**Como escolhe as sementes:** um item por coleção (`franchise_id`/`collection_id`) que tenha
concluído. Item concluído **sem** coleção também vira semente — é o que descobre a franquia de um
anime avulso pela primeira vez. Filme com `tmdb_missing_at` nunca é semente (`selectSeeds`): a
descoberta começa pelo detalhe do filme e daria 404 todo dia.

**Custo por semente:**

| Mídia | Descoberta | Requisições |
|---|---|---|
| Anime | `discoverFranchise` — BFS pelas relações (`SEQUEL`/`PREQUEL`/`PARENT`/`SIDE_STORY`), teto de 50 nós | 3–5 consultas encadeadas, cada uma segurada ~2 s pelo rate limiter |
| Filmes | `discoverCollection` — detalhe do filme + detalhe da coleção | 2 |
| Jogos | `discoverGameCollection` — referência + detalhe da coleção | 2 |
| Livros | `discoverBookSeries` — `cached_featured_series` do livro + expansão da série | 2 |

**A dos livros tem duas particularidades.** A expansão da série vai com deduplicação obrigatória
(`distinct_on: position` + `canonical_id IS NULL` + `is_partial_book false` + `compilation false` +
`position not null`): sem isso a série volta com traduções ocupando a mesma posição. E o resultado
passa por uma **trava de sobreposição de autor** — a Hardcover às vezes marca `featured: true` na
série errada (o "1984" do Orwell aponta para "Rosato and Associates", 11 thrillers da Lisa
Scottoline), e sem a trava adicionar 1984 traria 10 livros alheios como "Quero Ler". Se menos de 50%
dos membros compartilham autor com a semente, a coleção é descartada e fica um `console.log`. Falha
fechada de propósito: coleção faltando é muito melhor que coleção errada — o custo é que série de
autoria rotativa (Warhammer, Star Wars Legends) não forma coleção.

Quando encontra membro novo, o `bulkUpsert` manda **todos** os membros, não só os novos. Isso é
intencional e seguro: o `ON CONFLICT` só mexe em `franchise_id`/`format` (filmes/jogos:
`collection_id`; livros: `collection_id` + `series_name` + `series_position`) via `COALESCE`, então
serve de backfill e nunca pisa no seu status ou nota.

> **Este é o job mais caro e o menos otimizado.** Não existe memória de "já verifiquei esta
> coleção": ele redescobre todas, todo dia, para na esmagadora maioria das vezes não achar nada.
> Ver §8.

---

## 4. Notificação de lançamentos — boot e diário, 09:00

`services/releaseNotifyService.ts`

Não bate em API externa — lê a data que já está no banco (mantida fresca pelos jobs de §2.3, §2.4 e
§2.5) e avisa o que lançou.

Varre `movie_library`, `game_library` e `books_library` com
`release_notified_at IS NULL AND status != 'dropped'` (nos livros a data é `published_date` e a
imagem é `cover_image`):

- Data no futuro ou ausente → deixa para reavaliar nos próximos dias.
- Lançou nos últimos **3 dias** → notifica e marca `release_notified_at`.
- Lançou há mais de 3 dias (backlog antigo) → marca em silêncio, sem notificar.

A janela de 3 dias evita que a primeira execução após adicionar um catálogo antigo dispare uma
avalanche de notificações.

## 5. Backfills de boot (one-shot)

Rodam uma vez a cada subida do processo e são idempotentes — se não há linha pendente, saem sem
fazer requisição nenhuma.

| Job | Alvo | Como |
|---|---|---|
| `backfillGameModes` | `game_modes IS NULL` | Lotes de 200 na IGDB. `NULL` = nunca buscado; `[]` = jogo sem modo conhecido. A distinção é o que impede o reprocessamento eterno. |
| `backfillSeriesSeasons` | `season_list IS NULL` | Uma chamada de detalhe TMDB por série, **sequencial**. |
| `backfillReleaseDates` (anime) | `end_date IS NULL AND anime_status = 'FINISHED'` | Lotes de 50 na AniList, reaproveitando o `updateSyncData`. |
| `backfillReleaseDates` (anime, último ep.) | `last_aired_episode IS NULL` e `anime_status = 'RELEASING'` não abandonado | Uma requisição por lote de 25 (`fetchLastAiredEpisodes`). Em regime quem mantém é o refresh horário; o backfill existe porque a linha só entra no refresh **depois** de ficar stale — sem ele o carrossel de episódios nasce vazio por até uma hora após subir. |
| `backfillReleaseDates` (séries) | `last_aired_episode IS NULL` e já estreada (`first_air_date <= hoje`) | Uma chamada de detalhe TMDB por série, concorrência 10. O recorte por data de estreia é o que dá saída garantida: série já estreada sempre tem `last_episode_to_air`. |

**Último episódio exibido do anime:** o refresh faz uma consulta extra ao `Page.airingSchedules`
(`fetchLastAiredEpisodes`) para os animes do lote que estão `RELEASING` e não foram abandonados —
o `nextAiringEpisode` do `Media` diz o que vem, não o que passou, e a data do anterior não é
dedutível (nem toda exibição é semanal). Vai em lotes de 25 ids com janela de 30 dias e no máximo
3 páginas, parando assim que todos os ids do lote forem encontrados; na prática é 1 requisição por
lote. Tem `try/catch` próprio: falhar aqui não desfaz o refresh do lote. Anime sem episódio na
janela não entra no resultado e **mantém** o valor guardado. Não precisa de backfill para
se manter em dia (TTL de 1 h), mas **precisa** do backfill de boot para não começar vazio.

**Limitação conhecida do `backfillReleaseDates` (anime):** a AniList devolve `endDate` incompleta
(sem dia ou mês) para alguns títulos antigos, e essas linhas ficam com `end_date` nulo — logo voltam
ao conjunto a cada boot. São poucas e vão em lote, então o custo é desprezível; a alternativa seria
um valor sentinela que confundiria "sem data" com "não buscado". **Não** pendure essa condição no
`findStale`: lá ela não teria saída e as linhas ficariam stale a cada 30 min para sempre.

Backfill de coluna nova nem sempre precisa virar job: quando dá, é melhor pendurar a condição no
`findStale*` da mídia (foi o que o `air_status IS NULL` fez) e deixar o job de 30 min resolver.

---

## 6. Quem escreve o quê

Colunas alimentadas por API externa. As demais (`status`, `score`, `is_cover`,
`season_states`, `cover_season`, timestamps de conclusão) são **suas** e nenhum job encosta nelas.

| Coluna | Criação | Drawer | Job 30 min | Sync coleções |
|---|:---:|:---:|:---:|:---:|
| `title`, capa | ✅ | ✅ | ✅ | só em item novo |
| `anime_status` / `movie_status` / `series_status` / `game_status` / `book_status` | ✅ | ✅ | ✅ | só em item novo |
| `air_status` (séries) | — | — | ✅ | — |
| `total_episodes` / `episodes` / `seasons` / `runtime` / `metacritic` | ✅ | ✅ | ✅ | só em item novo |
| data de lançamento/estreia | ✅ | ✅ | ✅ | só em item novo |
| `next_airing_episode` | — | — | ✅ | — |
| `last_aired_episode` (séries) | — | — | ✅ | — |
| `last_aired_episode` (anime) | — | — | ✅ (só `RELEASING`) | — |
| `end_date` (anime) | — | — | ✅ | ✅ (`COALESCE`) |
| `streaming_links`, `season_year`, `format` (anime) | ✅ | — | ✅ | ✅ (`COALESCE`) |
| `season_list` (séries) | ✅ | — | ✅ | — |
| `game_modes` | ✅ | — | — | ✅ |
| `genres` | — | ✅ | ✅ (`genres IS NULL` entra no `findStale*`) | — |
| `watch_providers` (filmes/séries) | — | ✅ | ✅ (`watch_providers IS NULL` entra no `findStale*`) | — |
| `platforms` (jogos) | — | ✅ | ✅ (`platforms IS NULL` entra no `findStale*`) | — |
| `franchise_id` / `collection_id` | ✅ | — | — | ✅ (`COALESCE`) |
| `detail_cache` / `detail_cached_at` | — | ✅ (o `GET /:id` grava) | ✅ (`backfillDetailCache`) | — |
| `series_name` / `series_position` (livros) | — | — | — | ✅ (`COALESCE`) — `readonly` no model |
| `synced_at` | — | — | ✅ | — |
| `imdb_id` (filmes/séries) | — | — | ✅ (`COALESCE`) | — |
| `tmdb_missing_at` (filmes/séries) | — | — | ✅ (grava no 404, zera no sync) | — |
| `tmdb_id` (filmes/séries) | ✅ | — | só na troca de id do §2.9 | — |
| `last_notified_episode` | — | — | ✅ | — |
| `release_notified_at` | — | — | — | job das 09:00 |

**Proteção de título e capa:** os `UPDATE` de sync usam `COALESCE(NULLIF($x, ''), coluna)`. Uma
resposta com o campo vazio — o TMDB em `pt-BR` devolve `poster_path` nulo de vez em quando — não
apaga um valor bom. Sem isso, um job silencioso a cada 30 min estragaria a biblioteca em escala.

---

## 7. Infraestrutura compartilhada

### Cache de resposta (`lib/cache.ts`)

`Map` em memória, TTL de **1 hora**, chave = método + URL + params + body. Some no restart.

Serve o catálogo, mas os jobs também passam por ele — ver §8.

### Retry (`lib/httpClient.ts`)

Timeout de 10 s, até **2 retentativas** em 429 e 5xx (e em erro sem resposta). Backoff de
300 ms × 2^tentativa, ou o `Retry-After` do cabeçalho quando existe. Erro 4xx que não seja 429 não
é retentado.

### Rate limiter (`lib/rateLimiter.ts`) — só AniList

A AniList documenta 90 req/min mas na prática degrada para ~30. Todo tráfego passa por
`queryAniList`, que aplica:

- intervalo mínimo de **2 s** entre consultas, serializadas numa fila;
- pausa proativa quando `X-RateLimit-Remaining` fica ≤ 5, até o `X-RateLimit-Reset`;
- cooldown ao receber 429.

O limiter é **global ao processo**: navegar no catálogo de anime durante o sync de coleções faz os
dois disputarem a mesma fila. A **Hardcover** tem limiter próprio, mas só como throttle de intervalo
mínimo (350 ms): ela não devolve nenhum header `x-ratelimit-*`, então o pacing por header fica inerte
de propósito. TMDB, IGDB e YouTube não têm limiter — só o retry.

### Erros

Todo job embrulha suas falhas em `notifyError`, que loga e manda ao Telegram pela notify-api, com
deduplicação de erro repetido. **Job nunca derruba o processo** e `notifyService` nunca lança.
A exceção é o 404 do TMDB, que não é falha e tem caminho próprio (§2.9).

---

## 8. Tempo estimado

> ⚠️ **São estimativas derivadas** da contagem de requisições e dos limites conhecidos, **não
> medições**. A parcela de rede (200–600 ms por requisição a TMDB/IGDB) varia com a VPS.

| Job | Fórmula | Exemplo |
|---|---|---|
| Anime (30 min) | `teto(N/50)` consultas × ~2 s | 200 anime stale → ~4 consultas → **~8 s** |
| Séries (30 min) | `teto(N/10)` rodadas × ~0,5 s | 100 séries stale → 10 rodadas → **~5 s** |
| Filmes (30 min) | `teto(N/10)` rodadas × ~0,5 s, N ≤ 100 | teto atingido → **~5 s** por execução |
| Jogos (30 min) | `teto(N/200)` consultas | 500 jogos stale → 3 consultas → **~2 s** |
| Livros (30 min) | `teto(N/200)` consultas × ~0,35 s | 300 livros stale → 2 consultas → **~1 s** |
| Coleções (04:00) | anime domina: 6–10 s por semente | 20 franquias + 15 coleções → **~3 a 4 min** |
| Lançamentos (09:00) | só banco | **< 1 s** |

Em regime normal os jobs de 30 min terminam em poucos segundos, porque quase nada está stale —
o volume real aparece na primeira execução após um deploy que mexa nas condições de staleness.

O pico previsível é o **primeiro tick depois de adicionar coluna a um `findStale*`**: a biblioteca
inteira fica stale de uma vez. Filmes têm teto de 100 por execução; séries e anime absorvem pelo
fatiamento; jogos e livros resolvem em poucas consultas em lote.

O `genres IS NULL` (as cinco mídias), o `watch_providers IS NULL` (filmes/séries) e o
`platforms IS NULL` (jogos) amortecem esse pico do mesmo jeito: o `migrate()` preenche a coluna a
partir do `detail_cache` antes do primeiro tick, sem requisição, e só o que nunca teve detalhe
cacheado fica stale. A saída é garantida porque todo sync grava array (`[]` = sem gênero, sem
assinatura no BR, sem plataforma conhecida). Exceção: jogo/livro que sumiu da API não volta no lote
e segue `NULL` — revisitado a cada tick, mas dentro de uma consulta em lote que já aconteceria.

---

## 9. Limitações conhecidas

Levantadas em revisão e **ainda não corrigidas**. Em ordem de impacto:

1. **O sync das 04:00 não tem memória.** Redescobre todas as coleções todo dia, sem
   `checked_at` nem TTL, para quase sempre não achar nada. É o maior desperdício da
   sincronização; o custo cai ~90% com uma coluna de última verificação e TTL maior para franquia
   cujos membros já lançaram.

2. **Os jobs leem pelo cache de 1 h da interface.** Conceitualmente errado: um refresh de fundo
   existe para buscar dado fresco e pode acabar gravando resposta de até 1 h atrás carimbando
   `synced_at = NOW()`. Hoje quase não morde — jogos têm TTL de 12 h, bem acima do cache. O
   apertado é **anime**, cujo TTL de 1 h coincide com o do cache. Falta um `skipCache` no caminho
   de anime e jogos. **Livros, filmes e séries já são a exceção**: `queryHardcover` e `queryTmdb`
   têm o parâmetro `cached`, e `fetchBooksSyncData`, `fetchMovieSyncData` e `fetchSeriesSyncData`
   passam `false` — é o modelo do que fazer nas outras.

3. **O cache nunca despeja nada.** Entrada expirada só sai se alguém pedir aquela chave de novo
   (`cacheGet`). Quem alimenta o crescimento é a busca do catálogo: com debounce, digitar "naruto"
   grava `nar`, `naru`, `narut`, `naruto`, e três dessas nunca mais serão pedidas. Falta teto de
   tamanho e varredura periódica.

4. **Anime sincroniza item abandonado; as outras mídias não.** O `findStale` de anime não filtra
   por `status`, enquanto séries, filmes, jogos e livros têm `status != 'dropped'` na query. Anime
   abandonado consome cota da API mais sensível do conjunto sem gerar notificação (o
   `detectAndNotify` já pula abandonado).

5. **Livro sem posição na série fica fora da coleção.** O `position: {_is_null: false}` da
   deduplicação é obrigatório (sem ele o `distinct_on: position` colapsaria **todos** os livros sem
   posição num membro arbitrário), mas o efeito colateral é que volume que a Hardcover nunca
   posicionou desaparece da coleção. Um membro faltando é melhor que um errado, mas é uma perda real.

6. **A trava de autor nega série de autoria rotativa.** Warhammer, Star Wars Legends, Wild Cards e
   mangá cujo crédito varia por volume ficam abaixo dos 50% e perdem a coleção, com só um
   `console.log` para mostrar. Usar a **união** de todos os `cached_contributors` (ilustrador
   incluído) já é o mais permissivo que dá de graça.

7. **O token da Hardcover é um precipício anual.** Expira em 1 ano com reset em 1º de janeiro, e é
   exigido em **toda** consulta — numa manhã de janeiro todo o domínio de livros dá 401 de uma vez,
   busca do catálogo incluída. O `HardcoverError` de 401/403 tem mensagem própria e o `notifyError`
   manda ao Telegram, então dá para diagnosticar; falta prevenção (um check de uma query no boot).

---

## 10. Regras ao mexer nisso

- **Nada de fan-out ilimitado.** Onde a API é 1 requisição por item (TMDB), fatie com concorrência
  fixa; onde aceita lote (AniList, IGDB), itere por lote.
- **`try/catch` dentro da unidade** — item ou lote —, nunca em volta do job inteiro. Um item ruim
  não pode custar o ciclo dos outros.
- **Coluna nova num `findStale*` torna a biblioteca inteira stale de uma vez.** Confira se o
  fatiamento aguenta.
- **Condição de staleness precisa ter saída garantida.** `X IS NULL` só serve se o sync sempre
  preencher `X`. O `findStale` de anime já teve `season_year IS NULL`, e como a AniList devolve
  `seasonYear` nulo de verdade (filmes, OVAs), essas linhas eram rebuscadas a cada 30 min para
  sempre. Para "linha nunca sincronizada", use `synced_at IS NULL`.
- **Endpoint de leitura não sincroniza.** `GET` de biblioteca devolve o que está no banco; quem
  atualiza é o job.
- **Nunca sobrescreva título ou capa com valor vazio.** Use `COALESCE(NULLIF(...))`.
- **Job novo entra no `runSyncTick`** e é embrulhado em `singleFlight` + `notifyError`.
- **Coluna nova de biblioteca entra no `backupController`**, senão se perde no round-trip de
  export/import. A única exceção deliberada é `detail_cache`, que é cache re-derivável — ver
  [offline.md](offline.md).
- **Não invente notificação no refresh.** Comparar estado antigo com novo é responsabilidade dos
  `detectAndNotify`; lançamento é do job das 09:00.

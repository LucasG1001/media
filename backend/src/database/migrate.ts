import { pool } from "./connection.js";

export async function migrate(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS anime_library (
      id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      anilist_id       INTEGER NOT NULL UNIQUE,
      title            TEXT NOT NULL,
      cover_image      TEXT,
      status           TEXT NOT NULL DEFAULT 'plan_to_watch',
      score            NUMERIC(3,1) DEFAULT 0,
      watched_episodes INTEGER NOT NULL DEFAULT 0,
      total_episodes   INTEGER DEFAULT 0,
      anime_status     TEXT NOT NULL DEFAULT 'FINISHED',
      created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    ALTER TABLE anime_library
    ADD COLUMN IF NOT EXISTS anime_status TEXT NOT NULL DEFAULT 'FINISHED';
  `);

  await pool.query(`
    ALTER TABLE anime_library
    ADD COLUMN IF NOT EXISTS next_airing_episode JSONB,
    ADD COLUMN IF NOT EXISTS streaming_links JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS synced_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS watched_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS season_year INTEGER;
  `);

  await pool.query(`
    ALTER TABLE anime_library
    ADD COLUMN IF NOT EXISTS franchise_id INTEGER,
    ADD COLUMN IF NOT EXISTS format TEXT;
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_anime_library_franchise_id ON anime_library (franchise_id);
  `);

  await pool.query(`
    ALTER TABLE anime_library
    ADD COLUMN IF NOT EXISTS is_cover BOOLEAN NOT NULL DEFAULT FALSE;
  `);

  // Data do último episódio exibido (endDate da AniList, ISO YYYY-MM-DD).
  // NULL = nunca buscado ou data incompleta na API; ver releaseDateBackfillService.
  await pool.query(`
    ALTER TABLE anime_library
    ADD COLUMN IF NOT EXISTS end_date TEXT;
  `);

  // Último episódio já exibido ({episode, airingAt}), do airingSchedules da
  // AniList. Só é gravado enquanto o anime está RELEASING — é o que alimenta o
  // carrossel de episódios recentes. NULL = nunca buscado.
  await pool.query(`
    ALTER TABLE anime_library
    ADD COLUMN IF NOT EXISTS last_aired_episode JSONB;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS movie_library (
      id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tmdb_id       INTEGER NOT NULL UNIQUE,
      title         TEXT NOT NULL,
      poster_image  TEXT,
      status        TEXT NOT NULL DEFAULT 'plan_to_watch',
      score         NUMERIC(3,1) DEFAULT 0,
      release_date  TEXT,
      runtime       INTEGER,
      movie_status  TEXT NOT NULL DEFAULT 'RELEASED',
      watched_at    TIMESTAMPTZ,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    ALTER TABLE movie_library
    ADD COLUMN IF NOT EXISTS collection_id INTEGER;
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_movie_library_collection_id ON movie_library (collection_id);
  `);

  await pool.query(`
    ALTER TABLE movie_library
    ADD COLUMN IF NOT EXISTS is_cover BOOLEAN NOT NULL DEFAULT FALSE;
  `);

  await pool.query(`
    ALTER TABLE movie_library
    ADD COLUMN IF NOT EXISTS release_notified_at TIMESTAMPTZ;
  `);

  // NULL = nunca sincronizado com o TMDB; findStaleMovies pega essas primeiro.
  await pool.query(`
    ALTER TABLE movie_library
    ADD COLUMN IF NOT EXISTS synced_at TIMESTAMPTZ;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS series_library (
      id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tmdb_id         INTEGER NOT NULL UNIQUE,
      title           TEXT NOT NULL,
      poster_image    TEXT,
      status          TEXT NOT NULL DEFAULT 'plan_to_watch',
      score           NUMERIC(3,1) DEFAULT 0,
      first_air_date  TEXT,
      seasons         INTEGER,
      episodes        INTEGER,
      series_status   TEXT NOT NULL DEFAULT 'RELEASED',
      watched_at      TIMESTAMPTZ,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    ALTER TABLE series_library
    ADD COLUMN IF NOT EXISTS next_airing_episode JSONB,
    ADD COLUMN IF NOT EXISTS synced_at TIMESTAMPTZ;
  `);

  await pool.query(`
    ALTER TABLE series_library
    ADD COLUMN IF NOT EXISTS last_notified_episode INTEGER;
  `);

  await pool.query(`
    UPDATE series_library
    SET last_notified_episode = (next_airing_episode->>'episode')::int - 1
    WHERE last_notified_episode IS NULL
      AND next_airing_episode IS NOT NULL
      AND (next_airing_episode->>'airingAt')::bigint <= EXTRACT(EPOCH FROM NOW());
  `);

  // season_list = metadado das temporadas (TMDB); NULL = ainda não backfilled.
  // season_states = estado do usuário por temporada ({ "1": {status,score,notes,lastAccessAt} });
  // score da série = média das notas > 0. Ver backfillSeriesSeasons e setSeasonState.
  await pool.query(`
    ALTER TABLE series_library
    ADD COLUMN IF NOT EXISTS season_list JSONB,
    ADD COLUMN IF NOT EXISTS season_scores JSONB,
    ADD COLUMN IF NOT EXISTS season_states JSONB;
  `);

  // Converte o formato antigo (season_scores = { "1": 8.5 }) para season_states.
  await pool.query(`
    UPDATE series_library
    SET season_states = (
      SELECT jsonb_object_agg(
        key,
        jsonb_build_object('status', 'plan_to_watch', 'score', (value)::numeric)
      )
      FROM jsonb_each_text(season_scores)
    )
    WHERE season_states IS NULL AND season_scores IS NOT NULL AND season_scores <> '{}'::jsonb;
  `);

  // Zera nota legada da série (antes das temporadas o modal da série tinha campo
  // Nota): score da série é a média das temporadas avaliadas, então nota sem
  // nenhuma temporada avaliada é fantasma. Roda a cada boot — a condição só bate
  // em linha inconsistente.
  await pool.query(`
    UPDATE series_library
    SET score = 0
    WHERE score > 0
      AND NOT EXISTS (
        SELECT 1
        FROM jsonb_each(COALESCE(season_states, '{}'::jsonb)) AS state(key, value)
        WHERE (value->>'score')::numeric > 0
      );
  `);

  // Número da temporada usada como capa da coleção (NULL = pôster da série).
  await pool.query(`
    ALTER TABLE series_library
    ADD COLUMN IF NOT EXISTS cover_season INTEGER;
  `);

  // Último episódio exibido ({season, episode, airDate}), do last_episode_to_air
  // do TMDB. Com o next_airing_episode diz se a temporada encerrou.
  // NULL = nunca buscado; ver releaseDateBackfillService.
  await pool.query(`
    ALTER TABLE series_library
    ADD COLUMN IF NOT EXISTS last_aired_episode JSONB;
  `);

  // Status de exibição cru do TMDB ("Returning Series"/"Ended"/"Canceled"/...).
  // Distinto de series_status (RELEASED/UPCOMING, derivado da data de estreia).
  // NULL = nunca sincronizado; findStaleSeries usa isso para fazer o backfill.
  await pool.query(`
    ALTER TABLE series_library
    ADD COLUMN IF NOT EXISTS air_status TEXT;
  `);

  await pool.query(`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'game_library' AND column_name = 'rawg_id'
      ) THEN
        DROP TABLE game_library;
      END IF;
    END $$;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS game_library (
      id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      igdb_id           INTEGER NOT NULL UNIQUE,
      title             TEXT NOT NULL,
      background_image  TEXT,
      status            TEXT NOT NULL DEFAULT 'plan_to_play',
      score             NUMERIC(3,1) DEFAULT 0,
      released          TEXT,
      metacritic        INTEGER,
      game_status       TEXT NOT NULL DEFAULT 'RELEASED',
      finished_at       TIMESTAMPTZ,
      created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    UPDATE game_library
    SET background_image = REPLACE(background_image, 'https://images.igdb.com/igdb/image/upload', '/api/game/image')
    WHERE background_image LIKE 'https://images.igdb.com/igdb/image/upload/%';
  `);

  await pool.query(`
    ALTER TABLE game_library
    ADD COLUMN IF NOT EXISTS collection_id INTEGER;
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_game_library_collection_id ON game_library (collection_id);
  `);

  await pool.query(`
    ALTER TABLE game_library
    ADD COLUMN IF NOT EXISTS is_cover BOOLEAN NOT NULL DEFAULT FALSE;
  `);

  await pool.query(`
    ALTER TABLE game_library
    ADD COLUMN IF NOT EXISTS release_notified_at TIMESTAMPTZ;
  `);

  // NULL = ainda não backfilled; [] = jogo sem modo conhecido. Distinção usada
  // pelo backfill (backfillGameModes) para só reprocessar linhas nunca buscadas.
  await pool.query(`
    ALTER TABLE game_library
    ADD COLUMN IF NOT EXISTS game_modes TEXT[];
  `);

  // NULL = nunca sincronizado com a IGDB; findStaleGames pega essas primeiro.
  await pool.query(`
    ALTER TABLE game_library
    ADD COLUMN IF NOT EXISTS synced_at TIMESTAMPTZ;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS books_library (
      id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      hardcover_id     INTEGER NOT NULL UNIQUE,
      title            TEXT NOT NULL,
      cover_image      TEXT,
      authors          TEXT,
      status           TEXT NOT NULL DEFAULT 'plan_to_read',
      score            NUMERIC(3,1) DEFAULT 0,
      published_date   TEXT,
      page_count       INTEGER,
      read_at          TIMESTAMPTZ,
      created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    ALTER TABLE books_library
    ADD COLUMN IF NOT EXISTS is_cover BOOLEAN NOT NULL DEFAULT FALSE;
  `);

  // Livros migraram do Google Books para a Hardcover: o id externo passou a ser INTEGER e
  // não existe mapeamento confiável entre os dois catálogos (as linhas antigas eram
  // duplicatas do lixo do Google Books — o mesmo "Hunger Games" três vezes, box sets,
  // nenhuma lida). A biblioteca é recriada pela Hardcover. A sequência é idempotente e se
  // desliga: depois da primeira subida toda linha tem hardcover_id e o DELETE não casa
  // com nada — importante porque migrate() roda a cada boot.
  await pool.query(`ALTER TABLE books_library ADD COLUMN IF NOT EXISTS hardcover_id INTEGER;`);
  await pool.query(`DELETE FROM books_library WHERE hardcover_id IS NULL;`);
  await pool.query(`ALTER TABLE books_library DROP COLUMN IF EXISTS google_books_id;`);
  await pool.query(`ALTER TABLE books_library ALTER COLUMN hardcover_id SET NOT NULL;`);
  // Este é o nome que o UNIQUE do CREATE TABLE gera: no banco novo o IF NOT EXISTS vira
  // no-op, no antigo cria o índice. ON CONFLICT (hardcover_id) exige índice único.
  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS books_library_hardcover_id_key ON books_library (hardcover_id);
  `);

  // YouTube: músicas e vídeos na mesma tabela, separados por `kind`. Sem coleção
  // nem tag — os dois modelos foram removidos (ver os DROPs abaixo).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS youtube_library (
      id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      video_id          TEXT NOT NULL UNIQUE,
      title             TEXT NOT NULL,
      channel_id        TEXT,
      channel_title     TEXT,
      channel_thumbnail TEXT,
      thumbnail         TEXT,
      duration_seconds  INTEGER,
      view_count        BIGINT,
      published_at      TEXT,
      description       TEXT,
      kind              TEXT NOT NULL DEFAULT 'video',
      status            TEXT NOT NULL DEFAULT 'liked',
      score             NUMERIC(3,1) DEFAULT 0,
      liked_at          TIMESTAMPTZ,
      last_access_at    TIMESTAMPTZ,
      synced_at         TIMESTAMPTZ,
      notes             TEXT,
      created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  // Banco antigo: o que já existia em youtube_library vira `video` pelo DEFAULT.
  await pool.query(`
    ALTER TABLE youtube_library
    ADD COLUMN IF NOT EXISTS channel_id TEXT,
    ADD COLUMN IF NOT EXISTS channel_thumbnail TEXT,
    ADD COLUMN IF NOT EXISTS notes TEXT,
    ADD COLUMN IF NOT EXISTS last_access_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS synced_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'video';
  `);

  await pool.query(`
    UPDATE youtube_library
    SET status = 'liked', liked_at = COALESCE(liked_at, created_at)
    WHERE status = 'plan_to_watch';
  `);

  await pool.query(`
    ALTER TABLE youtube_library ALTER COLUMN status SET DEFAULT 'liked';
  `);

  // A mídia Música tinha tabela própria e foi fundida aqui como `kind = 'music'`.
  // Vídeo que existia nas duas fica numa linha só, como música; nota e anotação
  // da linha de música valem quando preenchidas, senão ficam as do vídeo.
  // `synced_at` não é copiado (a coluna pode nem existir lá): NULL entra no
  // próximo refresh. Roda uma vez: a tabela de origem é removida no mesmo bloco.
  await pool.query(`
    DO $$
    BEGIN
      IF to_regclass('public.music_library') IS NOT NULL THEN
        INSERT INTO youtube_library
          (video_id, title, channel_id, channel_title, channel_thumbnail, thumbnail,
           duration_seconds, view_count, published_at, description, kind, status, score,
           liked_at, last_access_at, notes, created_at, updated_at)
        SELECT video_id, title, channel_id, channel_title, channel_thumbnail, thumbnail,
               duration_seconds, view_count, published_at, description, 'music', status, score,
               liked_at, last_access_at, notes, created_at, updated_at
          FROM music_library
        ON CONFLICT (video_id) DO UPDATE SET
          kind = 'music',
          notes = COALESCE(NULLIF(EXCLUDED.notes, ''), youtube_library.notes),
          score = CASE WHEN COALESCE(EXCLUDED.score, 0) > 0 THEN EXCLUDED.score ELSE youtube_library.score END,
          last_access_at = GREATEST(youtube_library.last_access_at, EXCLUDED.last_access_at);
        DROP TABLE music_library;
      END IF;
    END $$;
  `);

  // Coleções e tags do YouTube foram removidas, e com elas os modelos de
  // classificação anteriores (tag única, categoria/subcategoria). Derrubar a
  // coluna leva junto a FK e o índice, por isso a tabela de coleção cai depois.
  await pool.query(`
    ALTER TABLE youtube_library
    DROP COLUMN IF EXISTS collection_id,
    DROP COLUMN IF EXISTS is_cover,
    DROP COLUMN IF EXISTS tags,
    DROP COLUMN IF EXISTS tag,
    DROP COLUMN IF EXISTS category,
    DROP COLUMN IF EXISTS subcategory;
  `);
  await pool.query(`DROP TABLE IF EXISTS youtube_collection;`);

  // Playlists do YouTube: N:N (um item pode estar em várias), separadas por
  // `kind` e com ordem própria (`position`). O nome não reaproveita
  // `youtube_collection` de propósito: essa é derrubada logo acima a cada boot.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS youtube_playlist (
      id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name       TEXT NOT NULL,
      kind       TEXT NOT NULL DEFAULT 'video',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS youtube_playlist_kind_name_key
      ON youtube_playlist (kind, LOWER(name));
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS youtube_playlist_item (
      playlist_id UUID NOT NULL REFERENCES youtube_playlist(id) ON DELETE CASCADE,
      entry_id    UUID NOT NULL REFERENCES youtube_library(id) ON DELETE CASCADE,
      position    INTEGER NOT NULL,
      added_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (playlist_id, entry_id)
    );
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS youtube_playlist_item_entry_idx ON youtube_playlist_item (entry_id);
  `);

  // Anotação livre do usuário. NULL = nunca anotado. Séries não têm coluna: a
  // anotação é por temporada e mora dentro de season_states.
  await pool.query(`ALTER TABLE anime_library   ADD COLUMN IF NOT EXISTS notes TEXT;`);
  await pool.query(`ALTER TABLE movie_library   ADD COLUMN IF NOT EXISTS notes TEXT;`);
  await pool.query(`ALTER TABLE game_library    ADD COLUMN IF NOT EXISTS notes TEXT;`);
  await pool.query(`ALTER TABLE books_library   ADD COLUMN IF NOT EXISTS notes TEXT;`);
  await pool.query(`ALTER TABLE youtube_library ADD COLUMN IF NOT EXISTS notes TEXT;`);

  // Última vez assistido/jogado. Distinta do timestamp de conclusão, que marca a
  // PRIMEIRA conclusão e é zerado ao sair do status concluído. NULL = nunca.
  // Livros ficam fora (só read_at).
  await pool.query(`ALTER TABLE anime_library   ADD COLUMN IF NOT EXISTS last_access_at TIMESTAMPTZ;`);
  await pool.query(`ALTER TABLE movie_library   ADD COLUMN IF NOT EXISTS last_access_at TIMESTAMPTZ;`);
  await pool.query(`ALTER TABLE series_library  ADD COLUMN IF NOT EXISTS last_access_at TIMESTAMPTZ;`);
  await pool.query(`ALTER TABLE game_library    ADD COLUMN IF NOT EXISTS last_access_at TIMESTAMPTZ;`);
  await pool.query(`ALTER TABLE youtube_library ADD COLUMN IF NOT EXISTS last_access_at TIMESTAMPTZ;`);

  // Backfill: o que já estava concluído tem a conclusão como último acesso
  // conhecido. Roda a cada boot e só toca linha ainda sem data — as duas colunas
  // passam a ser gravadas juntas, então uma linha nova nunca cai aqui.
  // O YouTube não entra: liked_at é quando o vídeo foi curtido, não quando foi
  // aberto, e NULL = "nunca abri" é a semântica correta.
  await pool.query(`
    UPDATE anime_library SET last_access_at = watched_at
     WHERE last_access_at IS NULL AND watched_at IS NOT NULL;
  `);
  await pool.query(`
    UPDATE movie_library SET last_access_at = watched_at
     WHERE last_access_at IS NULL AND watched_at IS NOT NULL;
  `);
  await pool.query(`
    UPDATE series_library SET last_access_at = watched_at
     WHERE last_access_at IS NULL AND watched_at IS NOT NULL;
  `);
  await pool.query(`
    UPDATE game_library SET last_access_at = finished_at
     WHERE last_access_at IS NULL AND finished_at IS NOT NULL;
  `);

  // A flag `is_rewatching` foi trocada pelo status de revisita (rewatching/
  // replaying/rereading), que vive na própria coluna `status`.
  await pool.query(`ALTER TABLE anime_library   DROP COLUMN IF EXISTS is_rewatching;`);
  await pool.query(`ALTER TABLE movie_library   DROP COLUMN IF EXISTS is_rewatching;`);
  await pool.query(`ALTER TABLE series_library  DROP COLUMN IF EXISTS is_rewatching;`);
  await pool.query(`ALTER TABLE game_library    DROP COLUMN IF EXISTS is_rewatching;`);
  await pool.query(`ALTER TABLE youtube_library DROP COLUMN IF EXISTS is_rewatching;`);

  // A mesma limpeza dentro do JSONB das temporadas: `setSeasonState` faz merge,
  // então a chave sobreviveria para sempre. Guardado pelo LIKE — só toca linha
  // que ainda tem a chave.
  await pool.query(`
    UPDATE series_library
    SET season_states = (
      SELECT jsonb_object_agg(key, value - 'isRewatching')
      FROM jsonb_each(season_states)
    )
    WHERE season_states IS NOT NULL AND season_states::text LIKE '%isRewatching%';
  `);

  await pool.query(`UPDATE anime_library  SET status = 'plan_to_watch' WHERE status = 'watching';`);
  await pool.query(`UPDATE series_library SET status = 'plan_to_watch' WHERE status = 'watching';`);
  await pool.query(`UPDATE game_library   SET status = 'plan_to_play'  WHERE status = 'playing';`);
  await pool.query(`UPDATE books_library  SET status = 'plan_to_read'  WHERE status = 'reading';`);

  // Coleção de livros = série em destaque da Hardcover (`featured_series`), pela mesma
  // máquina de filmes/jogos: collection_id guarda o id da série e é a coluna de coleção
  // do is_cover. series_position é NUMERIC porque a posição da Hardcover é float8 com
  // meio-valor real (0.5 para conto, 3.5 para novela) e é ela que ordena a expansão, não
  // a data de publicação. series_name vem grátis na mesma resposta e evita uma
  // requisição só para escrever "Mistborn #2" — e tem de ficar fora de findStaleBooks.
  await pool.query(`
    ALTER TABLE books_library
    ADD COLUMN IF NOT EXISTS collection_id   INTEGER,
    ADD COLUMN IF NOT EXISTS series_name     TEXT,
    ADD COLUMN IF NOT EXISTS series_position NUMERIC(6,2);
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_books_library_collection_id ON books_library (collection_id);
  `);

  // RELEASED/UPCOMING derivado da data — a Hardcover tem lançamento futuro de verdade
  // dentro de série e também data nula em livro antigo (ver deriveBookStatus).
  // NULL em synced_at = nunca sincronizado; findStaleBooks pega essas primeiro.
  await pool.query(`
    ALTER TABLE books_library
    ADD COLUMN IF NOT EXISTS book_status         TEXT NOT NULL DEFAULT 'RELEASED',
    ADD COLUMN IF NOT EXISTS synced_at           TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS last_access_at      TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS release_notified_at TIMESTAMPTZ;
  `);

  // Mesmo backfill das outras mídias: o que já estava lido tem a conclusão como último
  // acesso conhecido. Só toca linha ainda sem data.
  await pool.query(`
    UPDATE books_library SET last_access_at = read_at
     WHERE last_access_at IS NULL AND read_at IS NOT NULL;
  `);

  // Cache de imagem: os bytes ficam em disco (IMAGE_CACHE_DIR), aqui fica só o
  // metadado — é o que torna o prune barato e dá backoff para URL que caiu.
  // content_type NULL = a última tentativa de download falhou.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS image_cache (
      url_hash     TEXT PRIMARY KEY,
      url          TEXT NOT NULL,
      content_type TEXT,
      bytes        INTEGER,
      fetched_at   TIMESTAMPTZ,
      last_hit_at  TIMESTAMPTZ
    );
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_image_cache_last_hit_at ON image_cache (last_hit_at);
  `);

  // Última resposta de detalhe da API externa, para o drawer abrir inteiro quando
  // ela estiver fora (ou o dispositivo offline). NULL = nunca cacheado; '{}' =
  // a última tentativa falhou (detail_cached_at é o relógio do retry).
  // Séries guardam também o detalhe por temporada em detail_cache->'seasons'.
  for (const table of ["anime_library", "movie_library", "series_library", "game_library", "books_library"]) {
    await pool.query(`
      ALTER TABLE ${table}
      ADD COLUMN IF NOT EXISTS detail_cache     JSONB,
      ADD COLUMN IF NOT EXISTS detail_cached_at TIMESTAMPTZ;
    `);
  }

  // NULL = nunca buscado (findStale* puxa a linha); [] = sem gênero conhecido.
  // O backfill a partir do detail_cache é idempotente e custa zero requisição.
  for (const table of ["anime_library", "movie_library", "series_library", "game_library", "books_library"]) {
    await pool.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS genres TEXT[];`);
    await pool.query(`
      UPDATE ${table}
         SET genres = ARRAY(SELECT jsonb_array_elements_text(detail_cache->'detail'->'genres'))
       WHERE genres IS NULL
         AND jsonb_typeof(detail_cache->'detail'->'genres') = 'array';
    `);
  }

  // Onde assistir (TMDB, BR, só assinatura) no formato do detalhe, [{name, logo}]:
  // o card mostra o logo e o filtro usa o nome. NULL = nunca buscado (findStale*
  // puxa a linha); [] = sem assinatura no BR. Backfill do detail_cache, sem requisição.
  for (const table of ["movie_library", "series_library"]) {
    await pool.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS watch_providers JSONB;`);
    await pool.query(`
      UPDATE ${table}
         SET watch_providers = detail_cache->'detail'->'watchProviders'
       WHERE watch_providers IS NULL
         AND jsonb_typeof(detail_cache->'detail'->'watchProviders') = 'array';
    `);
  }

  // Plataformas da IGDB (PC, PS5…). Mesma semântica de NULL/[] e backfill do genres.
  await pool.query(`ALTER TABLE game_library ADD COLUMN IF NOT EXISTS platforms TEXT[];`);
  await pool.query(`
    UPDATE game_library
       SET platforms = ARRAY(SELECT jsonb_array_elements_text(detail_cache->'detail'->'platforms'))
     WHERE platforms IS NULL
       AND jsonb_typeof(detail_cache->'detail'->'platforms') = 'array';
  `);

  // O TMDB apaga ids (duplicata mesclada, placeholder removido) sem redirecionar.
  // imdb_id é a âncora para reencontrar o item via /find (NULL = nunca buscado);
  // tmdb_missing_at marca o primeiro 404 (NULL = existe). A linha nunca é removida.
  for (const table of ["movie_library", "series_library"]) {
    await pool.query(`
      ALTER TABLE ${table}
      ADD COLUMN IF NOT EXISTS imdb_id         TEXT,
      ADD COLUMN IF NOT EXISTS tmdb_missing_at TIMESTAMPTZ;
    `);
  }
}

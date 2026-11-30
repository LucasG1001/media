import { useState, useEffect, useCallback, useMemo } from "react";
import { TabNav } from "../../components/TabNav/TabNav";
import { TopbarSlot } from "../../components/TopbarSlot/TopbarSlot";
import { MediaGrid } from "../../components/MediaGrid/MediaGrid";
import { FranchiseGrid } from "../../components/FranchiseGrid/FranchiseGrid";
import { GameDrawer } from "../../components/GameDrawer/GameDrawer";
import { GameWatch } from "../../components/GameWatch/GameWatch";
import { LibraryViewToggle } from "../../components/ViewToggle/ViewToggle";
import { GameLibraryModal } from "../../components/GameLibraryModal/GameLibraryModal";
import { SearchBar } from "../../components/SearchBar/SearchBar";
import { gameCardConfig } from "../../config/cards";
import { useGames } from "../../hooks/useGames";
import { useGameLibrary } from "../../hooks/useGameLibrary";
import { useDebounce } from "../../hooks/useDebounce";
import { useSingleSort } from "../../hooks/useSingleSort";
import { LibraryControls } from "../../components/LibraryControls/LibraryControls";
import type { GameCard, GameDetail } from "../../types/game";
import type { GameLibraryStatus, GameLibraryEntry, GameMode } from "../../types/gameLibrary";
import { GAME_LIBRARY_STATUS_LABELS, GAME_MODE_LABELS } from "../../types/gameLibrary";
import { MONTH_PT } from "../../utils/month";
import { getCurrentYear, getRecentYears } from "../../utils/year";
import { buildGameCollectionGroups, releaseTimeOf } from "../../utils/gameCollectionGroups";
import { gameLibraryEntryToCard } from "../../utils/gameLibraryEntryToCard";
import { collectionNav } from "../../utils/collectionNav";
import { useLibraryWatch } from "../../hooks/useLibraryWatch";
import { filterGroupsBySearch } from "../../utils/filterGroupsBySearch";
import { sortGroupsByAvgScore, sortGroupsByMemberDate } from "../../utils/sortGroups";
import { lastAccessTimeOf } from "../../utils/lastAccess";
import { GAME_GENRE_LABELS, buildGenreOptions, hasAllGenres, sameGenres, toggleGenre } from "../../utils/genreFacets";
import { GAME_PLATFORM_LABELS, buildPlatformOptions, hasAnyPlatform } from "../../utils/platformFacets";
import styles from "./GamesPage.module.css";
import { useOfflineTab } from "../../hooks/useOfflineTab";

const TABS = [
  { id: "popular", label: "Mais Populares" },
  { id: "upcoming", label: "Em Breve" },
  { id: "search", label: "Buscar" },
  { id: "library", label: "Minha Biblioteca" },
];

const STATUS_OPTIONS = Object.entries(GAME_LIBRARY_STATUS_LABELS) as [GameLibraryStatus, string][];
const MODE_OPTIONS = Object.entries(GAME_MODE_LABELS) as [GameMode, string][];

const RELEASE_OPTIONS: [string, string][] = [
  ["RELEASED", "Lançado"],
  ["UPCOMING", "Em breve"],
];

export function GamesPage() {
  const { activeTab, setActiveTab, disabledTabs } = useOfflineTab(TABS, "upcoming");
  const [searchQuery, setSearchQuery] = useState("");
  const [librarySearch, setLibrarySearch] = useState("");
  const [selectedGameId, setSelectedGameId] = useState<number | null>(null);
  const [selectedGameForModal, setSelectedGameForModal] = useState<GameCard | null>(null);
  const [libraryFilter, setLibraryFilter] = useState<GameLibraryStatus[]>([]);
  const [modeFilter, setModeFilter] = useState<GameMode[]>([]);
  const [releaseFilter, setReleaseFilter] = useState<string[]>([]);
  const [platformFilter, setPlatformFilter] = useState<string[]>([]);
  const [genreFilter, setGenreFilter] = useState<string[]>([]);
  const sort = useSingleSort("release");
  const [selectedYear, setSelectedYear] = useState(getCurrentYear());
  const [selectedMonth, setSelectedMonth] = useState(0);
  const debouncedSearch = useDebounce(searchQuery, 400);

  const { games, loading, error, hasNextPage, loadPopular, loadUpcoming, search, loadMore, reset } = useGames();
  const {
    entries: libraryEntries,
    loading: libraryLoading,
    error: libraryError,
    add: addEntry,
    update: updateEntry,
    updateMany: updateManyEntries,
    setCover: setCoverEntry,
    remove: removeEntry,
    removeMany: removeManyEntries,
    findByIgdbId,
  } = useGameLibrary();

  useEffect(() => {
    switch (activeTab) {
      case "popular": loadPopular(selectedYear, selectedMonth); break;
      case "upcoming": loadUpcoming(); break;
    }
  }, [activeTab, selectedYear, selectedMonth, loadPopular, loadUpcoming]);

  useEffect(() => {
    if (activeTab !== "search") return;
    if (debouncedSearch.length >= 2) search(debouncedSearch);
    else reset();
  }, [debouncedSearch, activeTab, search, reset]);

  const handleTabChange = (tabId: string) => {
    setActiveTab(tabId);
    setSearchQuery("");
    setLibrarySearch("");
    watch.disarm();
  };

  const handleCardClick = (game: GameCard) => {
    setSelectedGameId(game.id);
  };

  const handleOpenLibraryModal = useCallback((game: GameCard) => {
    setSelectedGameForModal(game);
  }, []);

  const handleModalSave = useCallback((game: GameCard, data: { status: GameLibraryStatus; score: number }) => {
    const existing = findByIgdbId(game.id);
    if (existing) {
      updateEntry(existing.id, { status: data.status, score: data.score, gameStatus: game.gameStatus });
    } else {
      addEntry({
        igdbId: game.id,
        title: game.title,
        backgroundImage: game.backgroundImage,
        released: game.released,
        metacritic: game.metacritic,
        gameStatus: game.gameStatus,
        status: data.status,
        score: data.score,
      });
    }
    setSelectedGameForModal(null);
  }, [findByIgdbId, updateEntry, addEntry]);

  const handleModalRemove = useCallback((id: string) => {
    removeEntry(id);
    setSelectedGameForModal(null);
  }, [removeEntry]);

  const handleGameLoad = useCallback((gameDetail: GameDetail) => {
    const entry = findByIgdbId(gameDetail.id);
    if (entry) {
      const needsUpdate =
        entry.gameStatus !== gameDetail.gameStatus ||
        entry.metacritic !== gameDetail.metacritic ||
        entry.released !== gameDetail.released ||
        entry.title !== gameDetail.title ||
        entry.backgroundImage !== gameDetail.backgroundImage ||
        !sameGenres(entry.genres, gameDetail.genres) ||
        !sameGenres(entry.platforms, gameDetail.platforms);

      if (needsUpdate) {
        updateEntry(entry.id, {
          title: gameDetail.title,
          backgroundImage: gameDetail.backgroundImage,
          released: gameDetail.released,
          metacritic: gameDetail.metacritic,
          gameStatus: gameDetail.gameStatus,
          genres: gameDetail.genres,
          platforms: gameDetail.platforms,
        });
      }
    }
  }, [findByIgdbId, updateEntry]);

  const toggleLibraryFilter = (status: GameLibraryStatus) =>
    setLibraryFilter((prev) =>
      prev.includes(status) ? prev.filter((s) => s !== status) : [...prev, status]
    );

  const toggleModeFilter = (mode: GameMode) =>
    setModeFilter((prev) =>
      prev.includes(mode) ? prev.filter((m) => m !== mode) : [...prev, mode]
    );

  const toggleReleaseFilter = (value: string) =>
    setReleaseFilter((prev) =>
      prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]
    );

  const { collectionGroups, genreOptions, platformOptions } = useMemo(() => {
    const hasFilter =
      libraryFilter.length > 0 ||
      modeFilter.length > 0 ||
      releaseFilter.length > 0 ||
      platformFilter.length > 0 ||
      genreFilter.length > 0;
    // Multi-seleção: OU dentro de cada grupo (gênero é E, facetado), E entre os grupos.
    const matchesOthers = (m: GameLibraryEntry) => {
      const statusOk = libraryFilter.length === 0 || libraryFilter.includes(m.status as GameLibraryStatus);
      const releaseOk = releaseFilter.length === 0 || releaseFilter.includes(m.gameStatus);
      const modeOk =
        modeFilter.length === 0 ||
        (m.gameModes?.some((mode) => modeFilter.includes(mode as GameMode)) ?? false);
      return statusOk && releaseOk && modeOk;
    };
    const platformOk = (m: GameLibraryEntry) => hasAnyPlatform(m.platforms, platformFilter);
    const genreOk = (m: GameLibraryEntry) => hasAllGenres(m.genres, genreFilter);
    const memberFilter = hasFilter
      ? (m: GameLibraryEntry) => matchesOthers(m) && platformOk(m) && genreOk(m)
      : undefined;
    const genreOptions = buildGenreOptions(
      libraryEntries.filter((m) => matchesOthers(m) && platformOk(m)),
      genreFilter,
      (m) => m.genres,
      GAME_GENRE_LABELS
    );
    const platformOptions = buildPlatformOptions(
      libraryEntries.filter((m) => matchesOthers(m) && genreOk(m)),
      platformFilter,
      (m) => m.platforms,
      GAME_PLATFORM_LABELS
    );
    let groups = buildGameCollectionGroups(libraryEntries, memberFilter);
    if (!hasFilter) {
      groups = groups.filter((g) => g.members.some((m) => m.status !== "dropped"));
    }
    groups =
      sort.field === "access"
        ? sortGroupsByMemberDate(groups, lastAccessTimeOf, sort.dir, "latest")
        : sort.field === "score"
        ? sortGroupsByAvgScore(groups, sort.dir)
        : sortGroupsByMemberDate(groups, releaseTimeOf, sort.dir);
    return { collectionGroups: filterGroupsBySearch(groups, librarySearch), genreOptions, platformOptions };
  }, [libraryEntries, libraryFilter, genreFilter, modeFilter, releaseFilter, platformFilter, sort.field, sort.dir, librarySearch]);

  // Visão de detalhe (palco + lista de coleções). Sem item para mostrar
  // (biblioteca vazia, carregando) `entry` vem vazio e a página cai na grade,
  // que já tem esses estados; filtro sem resultado mantém o último item no palco.
  const watch = useLibraryWatch("games-library-view", collectionGroups, activeTab === "library", (id) =>
    libraryEntries.find((entry) => entry.id === id)
  );
  const watchEntry = watch.entry;

  const gridKey =
    activeTab === "library"
      ? `library-${libraryFilter.join(",")}-${modeFilter.join(",")}-${releaseFilter.join(",")}-${platformFilter.join(",")}-${genreFilter.join(",")}-${sort.field}-${sort.dir}-${librarySearch}`
      : activeTab === "search"
      ? `search-${debouncedSearch}`
      : activeTab === "popular"
      ? `popular-${selectedYear}-${selectedMonth}`
      : activeTab;

  const drawerEntry = selectedGameId !== null ? findByIgdbId(selectedGameId) : undefined;

  // Navegar pela coleção sem fechar o drawer. A sequência é a que está na tela
  // (os grupos já vêm filtrados e ordenados). Só na biblioteca: no catálogo a
  // lista exibida é outra, e navegar pela coleção ali seria desorientador.
  const drawerNav = useMemo(
    () =>
      drawerEntry && activeTab === "library"
        ? collectionNav(collectionGroups, (m) => m.id === drawerEntry.id)
        : null,
    [drawerEntry, collectionGroups, activeTab]
  );

  // Na grade a barra fica no topo da página; no detalhe, compacta, dentro do
  // painel da lista.
  const libraryControls = (
    <LibraryControls
      compact={watchEntry !== undefined}
      searchValue={librarySearch}
      onSearchChange={setLibrarySearch}
      count={collectionGroups.length}
      filterGroups={[
        {
          key: "status",
          title: "Status",
          options: STATUS_OPTIONS.map(([value, label]) => ({ value, label })),
          selected: libraryFilter,
          onToggle: (v) => toggleLibraryFilter(v as GameLibraryStatus),
        },
        {
          key: "release",
          title: "Lançamento",
          options: RELEASE_OPTIONS.map(([value, label]) => ({ value, label })),
          selected: releaseFilter,
          onToggle: toggleReleaseFilter,
        },
        {
          key: "gameModes",
          title: "Modos de jogo",
          options: MODE_OPTIONS.map(([value, label]) => ({ value, label })),
          selected: modeFilter,
          onToggle: (v) => toggleModeFilter(v as GameMode),
        },
        {
          key: "platforms",
          // Plural de propósito: "Plataforma" já é o rótulo do gênero platformer.
          title: "Plataformas",
          options: platformOptions,
          selected: platformFilter,
          onToggle: (v) => setPlatformFilter((prev) => toggleGenre(prev, v)),
        },
        {
          key: "genres",
          title: "Gêneros",
          options: genreOptions,
          selected: genreFilter,
          onToggle: (v) => setGenreFilter((prev) => toggleGenre(prev, v)),
        },
      ]}
      onClearFilters={() => {
        setLibraryFilter([]);
        setModeFilter([]);
        setReleaseFilter([]);
        setPlatformFilter([]);
        setGenreFilter([]);
      }}
      sort={{
        active: sort.field,
        dir: sort.dir,
        options: [
          { field: "release", label: "Lançamento" },
          { field: "score", label: "Nota" },
          { field: "access", label: "Último acesso" },
        ],
        onSelect: sort.select,
      }}
      trailing={<LibraryViewToggle value={watch.view} onChange={watch.changeView} />}
    />
  );

  return (
    <div className={styles.page}>
      <h1 className={styles.srOnly}>Jogos</h1>

      <TopbarSlot inlineClassName={styles.tabWrapper}>
        <TabNav plain tabs={TABS} activeTab={activeTab} onTabChange={handleTabChange} disabledIds={disabledTabs} />
      </TopbarSlot>

      {activeTab === "popular" && (
        <div className={styles.selectorWrapper}>
          <select
            className={styles.filterSelect}
            value={selectedYear}
            onChange={(e) => setSelectedYear(parseInt(e.target.value))}
          >
            {getRecentYears().map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <select
            className={styles.filterSelect}
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(parseInt(e.target.value))}
          >
            <option value={0}>Ano inteiro</option>
            {MONTH_PT.map((name, i) => (
              <option key={i + 1} value={i + 1}>
                {name}
              </option>
            ))}
          </select>
        </div>
      )}

      {activeTab === "search" && (
        <div className={styles.searchWrapper}>
          <SearchBar
            value={searchQuery}
            onChange={setSearchQuery}
            loading={loading && searchQuery.length > 0}
            placeholder="Buscar jogo..."
          />
        </div>
      )}

      {activeTab === "library" && !watchEntry && libraryControls}

      {watchEntry ? (
        <GameWatch
          // Sem `key`: remontar a cada jogo recriaria o player.
          {...watch.props}
          controls={libraryControls}
          entry={watchEntry}
          groups={collectionGroups}
          navKeys={selectedGameForModal === null}
          onEdit={() => handleOpenLibraryModal(gameLibraryEntryToCard(watchEntry))}
          onGameLoad={handleGameLoad}
          onNotesChange={(notes) => { void updateEntry(watchEntry.id, { notes }); }}
        />
      ) : activeTab === "library" ? (
        <FranchiseGrid
          groups={collectionGroups}
          loading={libraryLoading}
          error={libraryError}
          cardConfig={gameCardConfig}
          entryToCard={gameLibraryEntryToCard}
          getExternalId={(e) => e.igdbId}
          onCardClick={handleCardClick}
          onAddToLibrary={handleOpenLibraryModal}
          getLibraryEntry={(id) => findByIgdbId(id)}
          onDeleteGroup={(group) => removeManyEntries(group.members.map((m) => m.id))}
          statusLabels={GAME_LIBRARY_STATUS_LABELS}
          onBulkSetStatus={(ids, status) => updateManyEntries(ids, status)}
          expandTitle="Ver jogos da coleção"
          coverIsCollectionOnly
          animationKey={gridKey}
          emptyMessage="Sua biblioteca está vazia."
          emptyHint="Adicione jogos para começar!"
        />
      ) : (
        <MediaGrid
          items={games}
          config={gameCardConfig}
          loading={loading}
          error={error}
          hasNextPage={hasNextPage}
          onLoadMore={loadMore}
          onCardClick={handleCardClick}
          onAddToLibrary={handleOpenLibraryModal}
          getLibraryEntry={(id) => findByIgdbId(id)}
          isLibraryView={false}
          animationKey={gridKey}
          emptyMessage={
            activeTab === "search" && searchQuery.length < 2
              ? "Digite pelo menos 2 caracteres para buscar."
              : "Nenhum jogo encontrado."
          }
        />
      )}

      {selectedGameId !== null && (
        <GameDrawer
          nav={
            drawerNav
              ? {
                  index: drawerNav.index,
                  total: drawerNav.total,
                  onPrev: drawerNav.prev ? () => setSelectedGameId(drawerNav.prev!.igdbId) : undefined,
                  onNext: drawerNav.next ? () => setSelectedGameId(drawerNav.next!.igdbId) : undefined,
                }
              : undefined
          }
          fallback={
            drawerEntry
              ? { title: drawerEntry.title, coverImage: drawerEntry.backgroundImage, placeholder: "🎮" }
              : undefined
          }
          gameId={selectedGameId}
          onClose={() => setSelectedGameId(null)}
          onGameLoad={handleGameLoad}
          notes={drawerEntry?.notes}
          onNotesChange={
            drawerEntry ? (notes) => { void updateEntry(drawerEntry.id, { notes }); } : undefined
          }
        />
      )}

      {selectedGameForModal !== null && (
        <GameLibraryModal
          game={selectedGameForModal}
          libraryEntry={findByIgdbId(selectedGameForModal.id)}
          onClose={() => setSelectedGameForModal(null)}
          onSave={handleModalSave}
          onRemove={handleModalRemove}
          onSetCover={(id) => {
            setCoverEntry(id);
            setSelectedGameForModal(null);
          }}
        />
      )}
    </div>
  );
}

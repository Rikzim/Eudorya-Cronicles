import { useEffect, useMemo, useRef, useState } from 'react';
import Flipbook from './book-engine/qbject/flipbook';
import { bookTextures, renderBookDeck, type BookDeck } from './book-engine/render-pages';
import type { ChronicleData } from './model';

const seal = `data:image/svg+xml;charset=utf-8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><circle cx="64" cy="64" r="53" fill="none" stroke="#d5b875" stroke-width="2"/><circle cx="64" cy="64" r="45" fill="none" stroke="#d5b875" stroke-opacity=".55"/><path d="M64 20 72 54 106 64 72 72 64 108 54 72 20 64 54 54Z" fill="#d5b875"/><circle cx="64" cy="64" r="8" fill="#241910" stroke="#d5b875"/></svg>')}`;

export function BookEngineStage({
  data,
  editing,
  screen,
  selectedId,
  mobilePage,
  indexOpen,
  chapterId,
  deskActions,
  onOpened,
  onOpenRealm,
  onOpenChapter,
  onDeskAction,
  onVerticalModeChange,
}: {
  data: ChronicleData;
  editing: boolean;
  screen: 'cover' | 'atlas' | 'realm';
  selectedId: string | null;
  mobilePage: 'map' | 'index' | 'identity' | 'chronicle';
  indexOpen: boolean;
  chapterId: string | null;
  deskActions: DeskToolAction[];
  onOpened: () => void;
  onOpenRealm: (id: string) => void;
  onOpenChapter: (id: string) => void;
  onDeskAction: (actionId: string) => void;
  onVerticalModeChange?: (isVertical: boolean) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Flipbook | null>(null);
  const openedRef = useRef(false);
  const dataForBookRef = useRef(data);
  const targetSpreadRef = useRef(0);
  const previousProgressRef = useRef(0);
  const callbacksRef = useRef({ onOpened, onOpenRealm, onOpenChapter, onDeskAction, onVerticalModeChange, selectedId, screen });
  const deskActionsRef = useRef(deskActions);
  deskActionsRef.current = deskActions;
  const [deck, setDeck] = useState<BookDeck | null>(null);
  const [assetsReady, setAssetsReady] = useState(false);
  const [loadingError, setLoadingError] = useState('');
  const [hasOpened, setHasOpened] = useState(false);
  const [loaderVisible, setLoaderVisible] = useState(true);
  const [loaderLeaving, setLoaderLeaving] = useState(false);

  if (!editing) dataForBookRef.current = data;
  const bookData = editing ? dataForBookRef.current : data;

  useEffect(() => {
    let active = true;
    setDeck(null);
    setAssetsReady(false);
    setLoadingError('');
    renderBookDeck(bookData).then((nextDeck) => {
      if (active) setDeck(nextDeck);
    }).catch((error: unknown) => {
      if (active) setLoadingError(error instanceof Error ? error.message : 'Falha ao preparar o livro.');
    });
    return () => { active = false; };
  }, [bookData]);

  const targetSpread = useMemo(() => {
    if (!deck || screen === 'cover') return 0;
    if (screen === 'atlas') {
      return mobilePage === 'index' || indexOpen ? deck.indexSpread : deck.atlasMapSpread;
    }
    if (mobilePage === 'chronicle' && chapterId) return deck.spreadByChapterId.get(chapterId) ?? deck.spreadByRealmId.get(selectedId ?? '') ?? deck.atlasMapSpread;
    return deck.spreadByRealmId.get(selectedId ?? '') ?? deck.atlasMapSpread;
  }, [chapterId, deck, indexOpen, mobilePage, screen, selectedId]);
  targetSpreadRef.current = targetSpread;
  callbacksRef.current = { onOpened, onOpenRealm, onOpenChapter, onDeskAction, onVerticalModeChange, selectedId, screen };

  useEffect(() => {
    if (!assetsReady) {
      setLoaderVisible(true);
      setLoaderLeaving(false);
      return;
    }
    setLoaderLeaving(true);
    const timer = window.setTimeout(() => setLoaderVisible(false), 480);
    return () => window.clearTimeout(timer);
  }, [assetsReady]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !deck) return;
    let active = true;
    const engine = new Flipbook({
      containerEl: host,
      pageWidth: 764,
      pageHeight: 1080,
      coverThickness: 9,
      pageThickness: 1.15,
      pageRootThickness: 5,
      coverMarginX: 9,
      coverMarginY: 10,
      pageEdgeColor: 0xb9a376,
      textureUrls: bookTextures(deck),
      pageActiveAreas: deck.activeAreas,
      deskActions: deskActionsRef.current,
      autoStartIntro: false,
      settings: {
        ambientLightColor: 0xf1dfb8,
        ambientLightIntensity: .42,
        spotLightColor: 0xffe0a1,
        spotLightIntensity: 56,
        spotLightPenumbra: .72,
      },
      onAssetsReady: () => {
        if (!active) return;
        if (!openedRef.current) {
          engine.previewClosedCover();
          if (callbacksRef.current.screen !== 'cover') {
            engine.openToSpread(targetSpreadRef.current || deck.atlasMapSpread, 2800);
          }
        } else {
          engine.initializeAtSpread(targetSpreadRef.current || deck.atlasMapSpread);
        }
        setAssetsReady(true);
      },
      onIntroComplete: () => {
        if (!active) return;
        openedRef.current = true;
        setHasOpened(true);
        callbacksRef.current.onOpened();
      },
      onPageChange: (progress) => {
        const wasMovingForward = progress > previousProgressRef.current;
        previousProgressRef.current = progress;
        if (openedRef.current && callbacksRef.current.screen === 'cover' && wasMovingForward && progress >= .95) {
          callbacksRef.current.onOpened();
        }
      },
      onActiveAreaClick: (area) => {
        if (!active) return;
        if (area.title === 'Voltar à identidade do reino' && area.entityId) {
          callbacksRef.current.onOpenRealm(area.entityId);
          return;
        }
        if (area.chapterId && area.entityId === callbacksRef.current.selectedId) {
          callbacksRef.current.onOpenChapter(area.chapterId);
          return;
        }
        if (area.entityId) callbacksRef.current.onOpenRealm(area.entityId);
      },
      onActiveAreaHover: () => {},
      onDeskAction: (actionId) => {
        if (!active) return;
        callbacksRef.current.onDeskAction(actionId);
      },
      onVerticalModeChange: (isVertical) => {
        if (!active) return;
        callbacksRef.current.onVerticalModeChange?.(isVertical);
      },
    });
    engineRef.current = engine;
    return () => {
      active = false;
      if (engineRef.current === engine) engineRef.current = null;
      engine.destroy();
    };
  }, [deck]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !assetsReady) return;
    if (editing) {
      engine.pause();
      return;
    }
    engine.resume();
    engine.setDeskActions(deskActions, screen !== 'cover');
    if (!openedRef.current) return;
    if (screen === 'cover') engine.closeBook();
    else engine.goToSpread(targetSpread);
  }, [assetsReady, deskActions, editing, screen, targetSpread]);

  const openBook = () => {
    const engine = engineRef.current;
    if (!engine || !assetsReady) return;
    if (!openedRef.current) void engine.playIntro();
    else engine.goToSpread(deck?.atlasMapSpread ?? 2);
  };

  return <section className={`book-engine-stage ${screen === 'cover' ? 'engine-cover-mode' : 'engine-reader-mode'} ${editing ? 'engine-editing-mode' : ''}`} aria-label="Livro interativo de Eudorya">
    <div className="book-engine-host" ref={hostRef}>
      <div className="intro-overlay" aria-hidden="true">
        <img className="logo" src={seal} alt="" />
        <img className="logo-shine" src={seal} alt="" />
        <div className="progress"><div className="progress-inner" /></div>
      </div>
    </div>
    {loaderVisible && !loadingError && <div className={`codex-loader${loaderLeaving ? ' is-leaving' : ''}`} role="status" aria-live="polite">
      <div className="codex-loader__astrolabe" aria-hidden="true">
        <span className="codex-loader__ring codex-loader__ring--outer" />
        <span className="codex-loader__ring codex-loader__ring--inner" />
        <span className="codex-loader__seal">E</span>
      </div>
      <p className="codex-loader__title">Eudorya</p>
      <span className="codex-loader__subtitle">A preparar o códice…</span>
      <div className="codex-loader__bar" aria-hidden="true"><i /></div>
    </div>}
    {loadingError && <div className="book-engine-loading book-engine-error" role="alert">{loadingError}</div>}
    {screen === 'cover' && <div className="book-engine-entry">
      <p>UMA CRÓNICA DE TERRAS E MEMÓRIAS</p>
      <button className="book-engine-open" type="button" onClick={openBook} disabled={!assetsReady || Boolean(loadingError)}>
        <span aria-hidden="true">✦</span>{openedRef.current ? 'Abrir o códice' : 'Abrir a crónica'}<span aria-hidden="true">✦</span>
      </button>
      <small>Arrasta a capa ou usa o botão para entrar</small>
    </div>}
    {screen !== 'cover' && !editing && hasOpened && deskActions.length > 0 && <nav className="sr-only" aria-label="Ferramentas da mesa">
      {deskActions.map((action) => <button key={action.id} type="button" onClick={() => onDeskAction(action.id)}>{action.tooltip || action.label}</button>)}
    </nav>}
    {screen !== 'cover' && !editing && hasOpened && <div className="engine-page-hint" aria-live="polite">
      <span>Desliza as páginas · usa ← → no teclado</span>
      <span className="engine-page-current">{screen === 'atlas' ? (indexOpen || mobilePage === 'index' ? 'ÍNDICE' : 'ATLAS') : mobilePage === 'chronicle' ? 'CRÓNICA' : 'REGISTO'}</span>
    </div>}
  </section>;
}

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { JSONContent } from '@tiptap/core';
import type { ReactNode } from 'react';
import { MapCanvas } from './MapCanvas';
import { BookEngineStage } from './BookEngineStage';
import {
  emptyChapter,
  EUDORYA_MAP_ASSET_ID,
  makeId,
  nowIso,
  slugify,
  type AssetRecord,
  type Chapter,
  type ChronicleData,
  type ChronicleEntity,
  type Realm,
  type MapRegionLink,
  type SnapshotRecord,
} from './model';
import {
  createPreImportSnapshot,
  deleteAssetIfUnused,
  deleteEntity,
  exportArchive,
  getAsset,
  initializeChronicle,
  listSnapshots,
  readChronicle,
  replaceChronicle,
  requestPersistentStorage,
  saveAsset,
  saveMapRegionLink,
  deleteMapRegionLink,
  saveEntity,
  validateArchive,
} from './storage';

type Screen = 'cover' | 'atlas' | 'realm';
type SaveState = 'loading' | 'saved' | 'saving' | 'error';
type MobilePage = 'map' | 'index' | 'identity' | 'chronicle';

const RichEditor = lazy(() => import('./EditorComponents').then((module) => ({ default: module.RichEditor })));
const ReadOnlyChapter = lazy(() => import('./EditorComponents').then((module) => ({ default: module.ReadOnlyChapter })));

function useAssetUrl(assetId: string | null, assets: AssetRecord[]): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    let created: string | null = null;
    const asset = assets.find((candidate) => candidate.id === assetId);
    if (!asset) { setUrl(null); return () => { active = false; }; }
    getAsset(asset.id).then((stored) => {
      if (!active || !stored) return;
      created = URL.createObjectURL(stored.blob);
      setUrl(created);
    }).catch(() => setUrl(null));
    return () => { active = false; if (created) URL.revokeObjectURL(created); };
  }, [assetId, assets]);
  return url;
}

function AssetImage({ assetId, assets, className = '', alt = '' }: { assetId: string; assets: AssetRecord[]; className?: string; alt?: string }) {
  const url = useAssetUrl(assetId, assets);
  return url ? <img className={className} src={url} alt={alt} /> : <div className={`image-missing ${className}`} aria-label="Imagem não disponível">✧</div>;
}

function Icon({ name }: { name: 'atlas' | 'edit' | 'plus' | 'back' | 'bookmark' | 'archive' | 'download' | 'upload' | 'close' | 'trash' | 'up' | 'down' | 'image' | 'book' | 'check' | 'info' | 'search' }) {
  const paths: Record<typeof name, ReactNode> = {
    atlas: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" /></>,
    edit: <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    back: <><path d="m15 18-6-6 6-6" /><path d="M20 12H9" /></>,
    bookmark: <path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4-6 4Z" />,
    archive: <><path d="M3 4h18v4H3zM5 8v12h14V8M10 12h4" /></>,
    download: <><path d="M12 3v12M7 10l5 5 5-5" /><path d="M5 20h14" /></>,
    upload: <><path d="M12 16V4M7 9l5-5 5 5" /><path d="M5 20h14" /></>,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
    trash: <><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6" /><path d="M10 11v5m4-5v5" /></>,
    up: <><path d="m6 14 6-6 6 6" /></>,
    down: <><path d="m6 10 6 6 6-6" /></>,
    image: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9" r="1.5" /><path d="m21 15-5-5L5 20" /></>,
    book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 1 4 17.5z" /><path d="M4 17.5A2.5 2.5 0 0 1 6.5 15H20M8 7h8" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-8h.01" /></>,
    search: <><circle cx="10.8" cy="10.8" r="6.4" /><path d="m16 16 4.2 4.2" /></>,
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

function cleanEntityReference(content: JSONContent, entityId: string): JSONContent {
  if (content.type === 'chronicleReference' && content.attrs?.entityId === entityId) {
    return { type: 'text', text: String(content.attrs.label ?? 'referência') };
  }
  if (!content.content) return content;
  return { ...content, content: content.content.map((child) => cleanEntityReference(child, entityId)) };
}

function updateEntityReferenceLabel(content: JSONContent, entityId: string, label: string): JSONContent {
  if (content.type === 'chronicleReference' && content.attrs?.entityId === entityId) {
    return { ...content, attrs: { ...content.attrs, label } };
  }
  if (!content.content) return content;
  return { ...content, content: content.content.map((child) => updateEntityReferenceLabel(child, entityId, label)) };
}

function App() {
  const [screen, setScreen] = useState<Screen>('atlas');
  const [data, setData] = useState<ChronicleData>({ schemaVersion: 1, entities: [], assets: [], mapRegions: [], updatedAt: nowIso() });
  const [ready, setReady] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('loading');
  const [saveMessage, setSaveMessage] = useState('A abrir o arquivo…');
  const [storagePersisted, setStoragePersisted] = useState<boolean | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [mobilePage, setMobilePage] = useState<MobilePage>('map');
  const [indexOpen, setIndexOpen] = useState(false);
  const [realmSearch, setRealmSearch] = useState('');
  const [modal, setModal] = useState<'archives' | 'import-confirm' | 'delete-confirm' | null>(null);
  const [pendingImport, setPendingImport] = useState<ChronicleData | null>(null);
  const [snapshots, setSnapshots] = useState<SnapshotRecord[]>([]);
  const [notice, setNotice] = useState('');
  const [storageUsage, setStorageUsage] = useState<string>('');
  const [chapterId, setChapterId] = useState<string | null>(null);
  const [isVerticalMode, setIsVerticalMode] = useState(false);
  const importInput = useRef<HTMLInputElement>(null);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const saveTimer = useRef<number | null>(null);
  const revision = useRef(0);

  const entities = data.entities;
  const selectedRealm = entities.find((entity) => entity.id === selectedId) ?? null;
  const realm = selectedRealm?.kind === 'realm' ? selectedRealm : null;

  useEffect(() => {
    let active = true;
    initializeChronicle().then(async (loaded) => {
      if (!active) return;
      setData(loaded);
      setSelectedId(loaded.entities[0]?.id ?? null);
      setReady(true);
      setSaveState('saved');
      setSaveMessage('Arquivo aberto');
      const persisted = await requestPersistentStorage();
      if (active) setStoragePersisted(persisted);
      const estimate = await navigator.storage?.estimate?.();
      if (active && estimate?.usage != null) setStorageUsage(`${Math.round(estimate.usage / 1024 / 1024)} MB usados`);
    }).catch((error: unknown) => {
      if (active) { setSaveState('error'); setSaveMessage(error instanceof Error ? error.message : 'Falha ao abrir o arquivo.'); }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!ready) return;
    revision.current += 1;
    const saveRevision = revision.current;
    setSaveState('saving');
    setSaveMessage('A guardar no arquivo…');
    const timer = window.setTimeout(() => {
      saveTimer.current = null;
      saveQueue.current = saveQueue.current.then(async () => {
        try {
          for (const entity of data.entities) await saveEntity(entity);
          if (revision.current === saveRevision) { setSaveState('saved'); setSaveMessage('Alterações guardadas'); }
        } catch (error) {
          if (revision.current === saveRevision) {
            setSaveState('error');
            setSaveMessage(error instanceof DOMException && error.name === 'QuotaExceededError' ? 'Sem espaço local: exporta um backup e remove imagens grandes.' : error instanceof Error ? error.message : 'Não foi possível guardar.');
          }
        }
      });
    }, 420);
    saveTimer.current = timer;
    return () => {
      window.clearTimeout(timer);
      if (saveTimer.current === timer) saveTimer.current = null;
    };
  }, [data.entities, ready]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const element = event.target as HTMLElement;
      if (element.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName)) return;
      if (event.key === 'Escape') {
        if (modal) setModal(null);
        else if (editing) setEditing(false);
        else if (screen !== 'cover') setScreen('atlas');
      }
      if (event.altKey && event.key === 'ArrowLeft' && screen === 'realm') { event.preventDefault(); setScreen('atlas'); setEditing(false); }
      if (event.altKey && event.key === 'ArrowRight' && screen === 'atlas' && realm) { event.preventDefault(); setScreen('realm'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing, modal, realm, screen]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const updateRealm = useCallback((update: (current: Realm) => Realm) => {
    setData((current) => ({ ...current, entities: current.entities.map((entity) => entity.id === selectedId && entity.kind === 'realm' ? update(entity) : entity) }));
  }, [selectedId]);

  const flushPendingSave = async () => {
    if (saveTimer.current !== null) { window.clearTimeout(saveTimer.current); saveTimer.current = null; }
    await saveQueue.current;
  };

  const persistRealmAndCollectAssets = async (updated: Realm, possibleOrphans: string[] = []) => {
    await flushPendingSave();
    await saveEntity(updated);
    const deletedIds: string[] = [];
    for (const id of possibleOrphans) if (await deleteAssetIfUnused(id)) deletedIds.push(id);
    setData((current) => ({
      ...current,
      entities: current.entities.map((entity) => entity.id === updated.id ? updated : entity),
      assets: current.assets.filter((asset) => !deletedIds.includes(asset.id)),
    }));
  };

  const openRealm = (id: string) => { setSelectedId(id); setScreen('realm'); setMobilePage('identity'); setEditing(false); setChapterId(null); setIndexOpen(false); };
  const openChapter = (id: string) => { setChapterId(id); setScreen('realm'); setMobilePage('chronicle'); setEditing(false); setIndexOpen(false); };
  const editAtlas = () => {
    const firstRealm = entities.find((entity): entity is Realm => entity.kind === 'realm');
    if (!selectedRealm || selectedRealm.kind !== 'realm') setSelectedId(firstRealm?.id ?? null);
    setScreen('atlas');
    setMobilePage('map');
    setIndexOpen(false);
    setEditing(true);
  };

  const saveMapRegion = async (region: MapRegionLink) => {
    await saveMapRegionLink(region);
    setData((current) => ({ ...current, mapRegions: [...current.mapRegions.filter((candidate) => candidate.id !== region.id && !(candidate.entityId === region.entityId && candidate.mapAssetId === region.mapAssetId && candidate.points)), region] }));
    setSelectedId(region.entityId);
    setNotice('Fronteira guardada no mapa.');
  };

  const removeMapRegion = async (id: string) => {
    await deleteMapRegionLink(id);
    setData((current) => ({ ...current, mapRegions: current.mapRegions.filter((region) => region.id !== id) }));
    setNotice('Fronteira removida.');
  };

  const enterAtlas = useCallback(() => {
    setScreen('atlas');
    setMobilePage('map');
    setIndexOpen(false);
  }, []);

  const createRealm = () => {
    const timestamp = nowIso();
    const next: Realm = {
      id: makeId('realm'), kind: 'realm', title: 'Novo reino', slug: `novo-reino-${Date.now().toString(36)}`, status: 'official', createdAt: timestamp, updatedAt: timestamp,
      motto: '', capital: '', monarch: '', dynasty: '', government: '', population: '', religion: '', language: '', symbols: '', crestAssetId: null, flagAssetId: null, chapters: [{ ...emptyChapter(), title: 'Fundação' }], relatedEntityIds: [],
    };
    setData((current) => ({ ...current, entities: [...current.entities, next] }));
    setSelectedId(next.id);
    setScreen('realm');
    setMobilePage('identity');
    setEditing(true);
    setChapterId(next.chapters[0].id);
  };

  const changeRealmField = (field: keyof Realm, value: string | null) => {
    if (!realm) return;
    if (field === 'title' && typeof value === 'string') {
      const entityId = realm.id;
      setData((current) => ({
        ...current,
        entities: current.entities.map((entity) => entity.id === entityId && entity.kind === 'realm'
          ? { ...entity, title: value, slug: slugify(value) }
          : entity.kind === 'realm'
            ? { ...entity, chapters: entity.chapters.map((chapter) => ({ ...chapter, body: updateEntityReferenceLabel(chapter.body, entityId, value) })) }
            : entity),
      }));
      return;
    }
    updateRealm((current) => ({ ...current, [field]: value, ...(field === 'title' && typeof value === 'string' ? { slug: slugify(value) } : {}) } as Realm));
  };

  const addChapter = () => {
    const chapter = emptyChapter();
    if (!realm) return;
    updateRealm((current) => ({ ...current, chapters: [...current.chapters, chapter] }));
    setChapterId(chapter.id);
  };

  const patchChapter = (id: string, patch: Partial<Chapter>) => {
    updateRealm((current) => ({ ...current, chapters: current.chapters.map((chapter) => chapter.id === id ? { ...chapter, ...patch } : chapter) }));
  };

  const removeChapterImage = async (chapter: Chapter, assetId: string) => {
    if (!realm) return;
    const updated: Realm = { ...realm, chapters: realm.chapters.map((item) => item.id === chapter.id ? { ...item, imageAssetIds: item.imageAssetIds.filter((id) => id !== assetId) } : item) };
    try { await persistRealmAndCollectAssets(updated, [assetId]); }
    catch (error) { setNotice(error instanceof Error ? error.message : 'Não foi possível remover a ilustração.'); }
  };

  const removeChapter = async (chapter: Chapter) => {
    if (!realm) return;
    const chapters = realm.chapters.length <= 1
      ? [{ ...chapter, title: '', subtitle: '', body: { type: 'doc', content: [{ type: 'paragraph' }] }, imageAssetIds: [], backgroundAssetId: null, pageLayout: 'classic' as const }]
      : realm.chapters.filter((item) => item.id !== chapter.id);
    const updated: Realm = { ...realm, chapters };
    try {
      await persistRealmAndCollectAssets(updated, [...chapter.imageAssetIds, ...(chapter.backgroundAssetId ? [chapter.backgroundAssetId] : [])]);
      if (chapterId === chapter.id) setChapterId(chapters.length === 1 && chapters[0].id === chapter.id ? chapter.id : null);
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Não foi possível remover o capítulo.'); }
  };

  const removeRealmImage = async (field: 'crestAssetId' | 'flagAssetId') => {
    if (!realm || !realm[field]) return;
    const oldAssetId = realm[field];
    const updated: Realm = { ...realm, [field]: null };
    try { await persistRealmAndCollectAssets(updated, [oldAssetId]); }
    catch (error) { setNotice(error instanceof Error ? error.message : 'Não foi possível remover a imagem.'); }
  };

  const moveChapter = (id: string, direction: -1 | 1) => {
    if (!realm) return;
    const index = realm.chapters.findIndex((chapter) => chapter.id === id);
    const nextIndex = index + direction;
    if (index < 0 || nextIndex < 0 || nextIndex >= realm.chapters.length) return;
    const chapters = [...realm.chapters];
    [chapters[index], chapters[nextIndex]] = [chapters[nextIndex], chapters[index]];
    updateRealm((current) => ({ ...current, chapters }));
  };

  const addImageToRealm = async (field: 'crestAssetId' | 'flagAssetId', file: File | undefined) => {
    if (!file || !realm) return;
    if (!file.type.startsWith('image/')) { setNotice('Escolhe um ficheiro de imagem.'); return; }
    try {
      const asset = await saveAsset(file);
      const oldAssetId = realm[field];
      const updated: Realm = { ...realm, [field]: asset.id };
      await persistRealmAndCollectAssets(updated, oldAssetId ? [oldAssetId] : []);
      setData((current) => ({ ...current, assets: [...current.assets.filter((item) => item.id !== asset.id), asset] }));
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Não foi possível guardar a imagem.'); }
  };

  const addChapterImages = async (id: string, files: FileList | null) => {
    if (!files || !realm) return;
    const stored: AssetRecord[] = [];
    try {
      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/')) continue;
        stored.push(await saveAsset(file));
      }
      setData((current) => ({ ...current, assets: [...current.assets, ...stored] }));
      patchChapter(id, { imageAssetIds: [...(realm.chapters.find((chapter) => chapter.id === id)?.imageAssetIds ?? []), ...stored.map((asset) => asset.id)] });
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Não foi possível guardar as imagens.'); }
  };

  const setChapterBackground = async (chapter: Chapter, file: File | undefined) => {
    if (!file || !realm) return;
    if (!file.type.startsWith('image/')) { setNotice('Escolhe um ficheiro de imagem.'); return; }
    try {
      const asset = await saveAsset(file);
      const updated: Realm = { ...realm, chapters: realm.chapters.map((item) => item.id === chapter.id ? { ...item, backgroundAssetId: asset.id } : item) };
      await persistRealmAndCollectAssets(updated, chapter.backgroundAssetId ? [chapter.backgroundAssetId] : []);
      setData((current) => ({ ...current, assets: [...current.assets.filter((item) => item.id !== asset.id), asset] }));
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Não foi possível guardar o fundo.'); }
  };

  const removeChapterBackground = async (chapter: Chapter) => {
    if (!realm || !chapter.backgroundAssetId) return;
    const updated: Realm = { ...realm, chapters: realm.chapters.map((item) => item.id === chapter.id ? { ...item, backgroundAssetId: null } : item) };
    try { await persistRealmAndCollectAssets(updated, [chapter.backgroundAssetId]); }
    catch (error) { setNotice(error instanceof Error ? error.message : 'Não foi possível remover o fundo.'); }
  };

  const handleDeleteRealm = async () => {
    if (!realm) return;
    const id = realm.id;
    const assetsUsed = [realm.crestAssetId, realm.flagAssetId, ...realm.chapters.flatMap((chapter) => [...chapter.imageAssetIds, chapter.backgroundAssetId])].filter((assetId): assetId is string => Boolean(assetId));
    const cleaned = data.entities.filter((entity) => entity.id !== id).map((entity) => entity.kind === 'realm' ? {
      ...entity,
      relatedEntityIds: entity.relatedEntityIds.filter((relatedId) => relatedId !== id),
      chapters: entity.chapters.map((chapter) => ({ ...chapter, body: cleanEntityReference(chapter.body, id) })),
    } : entity);
    try {
      await flushPendingSave();
      await deleteEntity(id);
      for (const entity of cleaned) await saveEntity(entity);
      const deletedAssets: string[] = [];
      for (const assetId of assetsUsed) if (await deleteAssetIfUnused(assetId)) deletedAssets.push(assetId);
      setData((current) => ({ ...current, entities: cleaned, assets: current.assets.filter((asset) => !deletedAssets.includes(asset.id)), mapRegions: current.mapRegions.filter((region) => region.entityId !== id) }));
      for (const region of data.mapRegions.filter((item) => item.entityId === id)) await deleteMapRegionLink(region.id);
      setSelectedId(cleaned[0]?.id ?? null);
      setScreen('atlas');
      setEditing(false);
      setModal(null);
      setNotice('O reino foi removido.');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Não foi possível remover o reino.'); }
  };

  const exportCurrent = async () => {
    try {
      const current = await readChronicle();
      const archive = await exportArchive(current);
      downloadBlob(archive, `eudorya-backup-${new Date().toISOString().slice(0, 10)}.eudorya`);
      setNotice('Backup exportado. Guarda o ficheiro num local seguro.');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Falha ao exportar.'); }
  };

  const chooseImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const parsed = await validateArchive(file);
      setPendingImport(parsed);
      setModal('import-confirm');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Não foi possível validar o pacote.'); }
    if (importInput.current) importInput.current.value = '';
  };

  const confirmImport = async () => {
    if (!pendingImport) return;
    try {
      await flushPendingSave();
      const current = await readChronicle();
      await createPreImportSnapshot(current);
      const localMap = data.assets.find((asset) => asset.id === EUDORYA_MAP_ASSET_ID);
      const importData = pendingImport.assets.some((asset) => asset.id === EUDORYA_MAP_ASSET_ID) || !localMap
        ? pendingImport
        : { ...pendingImport, assets: [...pendingImport.assets, localMap] };
      await replaceChronicle(importData);
      setData(importData);
      setSelectedId(importData.entities.find((entity) => entity.kind === 'realm')?.id ?? importData.entities[0]?.id ?? null);
      setPendingImport(null);
      setModal(null);
      setScreen('atlas');
      setEditing(false);
      setSaveState('saved');
      setSaveMessage('Crónica importada');
      setNotice('Importação concluída. Foi criado um snapshot local anterior.');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Falha ao importar o pacote.'); }
  };

  const showArchives = async () => {
    try { setSnapshots(await listSnapshots()); setModal('archives'); }
    catch (error) { setNotice(error instanceof Error ? error.message : 'Não foi possível ler os snapshots.'); }
  };

  const exportSnapshot = (snapshot: SnapshotRecord) => downloadBlob(snapshot.archive, `eudorya-snapshot-${snapshot.createdAt.slice(0, 10)}.eudorya`);

  const realmCount = entities.filter((entity) => entity.kind === 'realm').length;
  const realmCountLabel = realmCount === 1 ? '1 reino' : `${realmCount} reinos`;
  const searchTerm = realmSearch.trim().toLocaleLowerCase('pt-PT');
  const visibleRealms = entities.filter((entity): entity is Realm => entity.kind === 'realm' && `${entity.title} ${entity.capital}`.toLocaleLowerCase('pt-PT').includes(searchTerm));

  const isIndexOpen = indexOpen || mobilePage === 'index';
  const deskActions = useMemo<DeskToolAction[]>(() => {
    if (screen === 'cover') return [];
    if (screen === 'atlas') {
      return [
        { id: 'cover', label: 'CAPA', icon: 'cover', variant: 'seal', tooltip: 'Voltar à capa' },
        { id: 'archives', label: 'ARQUIVOS', sublabel: 'Backups & dados', icon: 'archive', tooltip: 'Backups e importação' },
        { id: 'edit-atlas', label: 'FRONTEIRAS', sublabel: 'Desenhar no mapa', icon: 'border', tooltip: 'Desenhar fronteiras' },
        { id: 'toggle-index', label: isIndexOpen ? 'VER MAPA' : 'ÍNDICE', sublabel: isIndexOpen ? 'Voltar ao atlas' : 'Reinos registados', icon: isIndexOpen ? 'map' : 'index', active: isIndexOpen, tooltip: isIndexOpen ? 'Ver mapa' : 'Abrir índice' },
        { id: 'new-realm', label: 'NOVO REINO', sublabel: 'Criar registo', icon: 'plus', variant: 'primary', tooltip: 'Criar novo reino' },
      ];
    }
    const isChronicle = mobilePage === 'chronicle';
    return [
      { id: 'cover', label: 'CAPA', icon: 'cover', variant: 'seal', tooltip: 'Voltar à capa' },
      { id: 'archives', label: 'ARQUIVOS', sublabel: 'Backups & dados', icon: 'archive', tooltip: 'Backups e importação' },
      { id: 'atlas', label: 'ATLAS', sublabel: 'Mapa do mundo', icon: 'atlas', tooltip: 'Voltar ao atlas' },
      { id: 'toggle-chronicle', label: isChronicle ? 'FICHA' : 'CRÓNICA', sublabel: isChronicle ? 'Dados do reino' : 'História & capítulos', icon: isChronicle ? 'identity' : 'chronicle', active: isChronicle, tooltip: isChronicle ? 'Ver ficha do reino' : 'Abrir crónica' },
      { id: 'edit-realm', label: 'EDITAR', sublabel: 'Editar reino', icon: 'edit', variant: 'primary', tooltip: 'Editar reino' },
    ];
  }, [isIndexOpen, mobilePage, screen]);

  const handleDeskAction = (actionId: string) => {
    switch (actionId) {
      case 'cover':
        setScreen('cover');
        setMobilePage('map');
        setIndexOpen(false);
        setEditing(false);
        break;
      case 'archives':
        void showArchives();
        break;
      case 'edit-atlas':
        if (editing) setEditing(false);
        else editAtlas();
        break;
      case 'toggle-index': {
        const nextOpen = !isIndexOpen;
        setIndexOpen(nextOpen);
        setMobilePage(nextOpen ? 'index' : 'map');
        break;
      }
      case 'new-realm':
        createRealm();
        break;
      case 'atlas':
        setScreen('atlas');
        setMobilePage('map');
        setIndexOpen(false);
        setEditing(false);
        break;
      case 'toggle-chronicle':
        if (mobilePage === 'chronicle') {
          setMobilePage('identity');
        } else {
          if (realm && !chapterId && realm.chapters[0]) setChapterId(realm.chapters[0].id);
          setMobilePage('chronicle');
        }
        break;
      case 'edit-realm':
        setEditing(true);
        break;
      default:
        break;
    }
  };

  if (!ready) return <main className="boot-screen"><div className="boot-mark">E</div><p>{saveState === 'error' ? saveMessage : 'A consultar os arquivos de Eudorya…'}</p>{saveState === 'error' && <button className="button button-gold" onClick={() => window.location.reload()}>Tentar novamente</button>}</main>;

  return <div className={`app-shell screen-${screen}${editing ? ' is-editing' : ''}`}>
    <main className="main-stage">
      <BookEngineStage data={data} editing={editing} screen={screen} selectedId={selectedId} mobilePage={mobilePage} indexOpen={indexOpen} chapterId={chapterId} deskActions={deskActions} onOpened={enterAtlas} onOpenRealm={openRealm} onOpenChapter={openChapter} onDeskAction={handleDeskAction} onVerticalModeChange={setIsVerticalMode} />
      {screen !== 'cover' && editing && <section key={`${screen}-${selectedId}`} className={`book-spread ${screen === 'realm' ? 'realm-spread' : 'atlas-spread'} mobile-${mobilePage}`} aria-label="Livro aberto">
        <div className={`page page-left ${screen === 'realm' ? 'page-map-page' : 'atlas-map-page'}`}>
          {screen === 'atlas' ? <MapCanvas spread assets={data.assets} regions={data.mapRegions} realms={entities.filter((entity): entity is Realm => entity.kind === 'realm')} selectedRealmId={selectedId} allowEdit={editing} onOpenRealm={openRealm} onSaveRegion={saveMapRegion} onDeleteRegion={removeMapRegion} /> : <div className="realm-banner-page">
            <div className="realm-banner-page__running"><span>CHRONICA REGNORUM</span><span>INSIGNIA</span></div>
            <div className="realm-banner-page__eyebrow">VEXILLUM REGNI</div>
            <div className="realm-banner-page__frame">
              <i className="realm-banner-page__corner top-left">✦</i><i className="realm-banner-page__corner top-right">✦</i><i className="realm-banner-page__corner bottom-left">✦</i><i className="realm-banner-page__corner bottom-right">✦</i>
              <div className="realm-banner-page__banner">
                {realm?.flagAssetId ? <AssetImage assetId={realm.flagAssetId} assets={data.assets} className="realm-banner-page__image" alt={`Bandeira de ${realm.title}`} /> : realm?.crestAssetId ? <AssetImage assetId={realm.crestAssetId} assets={data.assets} className="realm-banner-page__image is-crest" alt={`Brasão de ${realm.title}`} /> : <div className="realm-banner-page__empty"><span>✦</span><b>{realm?.title.slice(0, 1) ?? 'E'}</b><span>✦</span></div>}
              </div>
            </div>
            <h2>{realm?.title ?? 'Reino sem registo'}</h2>
            <p>{realm?.motto ? `“${realm.motto}”` : 'Estandarte do reino'}</p>
            <div className="realm-banner-page__folio">✧ &nbsp; SIGILLUM REGNI &nbsp; ✧</div>
          </div>}
        </div>
        <div className={`page page-right ${screen === 'realm' ? 'realm-info-page' : ''} ${screen === 'atlas' && !indexOpen ? 'index-closed' : ''}`}>
          {screen === 'atlas' ? <>
            <div className="page-running-head"><span>REGISTOS DO MUNDO</span><span>ÍNDICE DE REINOS</span><span>FOLIO 02</span></div>
            <div className="page-heading index-heading">
              <span className="eyebrow">TABULA REGNORUM</span>
              <h1>Reinos registados</h1>
              <p>{realmCountLabel} · arquivo local</p>
            </div>
            <label className="realm-search">
              <Icon name="search" />
              <input type="search" value={realmSearch} onChange={(event) => setRealmSearch(event.target.value)} placeholder="Pesquisar reino ou capital" aria-label="Pesquisar reinos pelo nome ou capital" />
              {realmSearch && <button type="button" onClick={() => setRealmSearch('')} aria-label="Limpar pesquisa"><Icon name="close" /></button>}
            </label>
            <div className="realm-index-list">
              {realmCount === 0 ? <div className="empty-index"><h2>Sem reinos</h2><p>Cria o primeiro registo para começar.</p><button className="button button-gold" onClick={createRealm}><Icon name="plus" />Criar reino</button></div> : visibleRealms.length === 0 ? <div className="empty-index search-empty"><h2>Nenhum resultado</h2><p>Tenta outro nome ou limpa a pesquisa.</p><button className="button button-small" onClick={() => setRealmSearch('')}>Limpar pesquisa</button></div> : visibleRealms.map((entity, index) => <button className="realm-index-entry" key={entity.id} onClick={() => openRealm(entity.id)}>
                <span className="index-number">{String(index + 1).padStart(2, '0')}</span><span className="index-ornament">✥</span><span className="index-name">{entity.title}<small>{entity.capital || 'Capital por registar'}</small></span><span className="index-arrow">↗</span>
                {entity.status === 'demonstration' && <span className="index-demo">DEMONSTRAÇÃO</span>}
              </button>)}
            </div>
            <div className="index-bottom-note"><span>—</span><p>As fronteiras são desenhadas no mapa e guardadas com cada reino.</p></div>
            <div className="page-folio"><span>✧</span> 02 <span>✧</span></div>
          </> : mobilePage === 'chronicle' ? <>
            <div className="page-running-head"><span>CHRONICA REGNORUM</span><span>HISTÓRIA</span><span>FOLIO 0{realm ? Math.max(3, entities.indexOf(realm) + 3) : 3}</span></div>
            <div className="chronicle-heading">
              <span className="eyebrow">ANNALES</span>
              <div className="chronicle-title-row"><h1>Crónica</h1>{editing && <button className="button button-small" onClick={addChapter}><Icon name="plus" />Capítulo</button>}</div>
              {realm && <p className="chronicle-subtitle">{realm.title}</p>}
            </div>
            {realm ? <div className={`chapter-scroll ${editing ? 'is-editing' : ''}`}>
              {realm.chapters.length === 0 ? <div className="empty-chapters"><span>✧</span><p>Esta crónica ainda não tem capítulos.</p>{editing && <button className="button button-gold" onClick={addChapter}><Icon name="plus" />Escrever primeiro capítulo</button>}</div> : realm.chapters.map((chapter, index) => <article className={`chapter-entry ${chapterId === chapter.id ? 'chapter-active' : ''}`} key={chapter.id}>
                {editing ? <>
                  <div className="chapter-editor-heading">
                    <span className="chapter-index">{String(index + 1).padStart(2, '0')}</span>
                    <input className="chapter-title-input" aria-label="Título do capítulo" value={chapter.title} onChange={(event) => patchChapter(chapter.id, { title: event.target.value })} />
                    <button className="tiny-icon" onClick={() => moveChapter(chapter.id, -1)} disabled={index === 0} aria-label="Mover capítulo para cima"><Icon name="up" /></button>
                    <button className="tiny-icon" onClick={() => moveChapter(chapter.id, 1)} disabled={index === realm.chapters.length - 1} aria-label="Mover capítulo para baixo"><Icon name="down" /></button>
                  </div>
                  <input className="chapter-subtitle-input" aria-label="Subtítulo do capítulo" value={chapter.subtitle} onChange={(event) => patchChapter(chapter.id, { subtitle: event.target.value })} placeholder="Subtítulo ou período histórico" />
                  <Suspense fallback={<div className="editor-loading">A abrir a pena…</div>}><RichEditor chapter={chapter} entities={entities} onChange={(body) => patchChapter(chapter.id, { body })} onOpenEntity={openRealm} /></Suspense>
                  <div className="chapter-image-controls">
                    <label className="button button-small"><Icon name="image" />Fundo da página<input type="file" accept="image/*" onChange={(event) => void setChapterBackground(chapter, event.target.files?.[0])} /></label>
                    <label className="chapter-layout-select">Disposição
                      <select aria-label={`Disposição de ${chapter.title}`} value={chapter.pageLayout ?? 'classic'} onChange={(event) => patchChapter(chapter.id, { pageLayout: event.target.value as Chapter['pageLayout'] })}>
                        <option value="classic">Clássica</option>
                        <option value="illustrated">Ilustrada</option>
                      </select>
                    </label>
                    <label className="button button-small"><Icon name="image" />Adicionar ilustração<input type="file" accept="image/*" multiple onChange={(event) => addChapterImages(chapter.id, event.target.files)} /></label>
                    <button className="text-button danger-text" onClick={() => void removeChapter(chapter)}><Icon name="trash" />Remover capítulo</button>
                  </div>
                  {chapter.backgroundAssetId && <div className="chapter-background-preview"><AssetImage assetId={chapter.backgroundAssetId} assets={data.assets} alt={`Fundo de ${chapter.title}`} /><span>FUNDO PERSONALIZADO</span><button className="text-button danger-text" onClick={() => void removeChapterBackground(chapter)}>Remover fundo</button></div>}
                  {!!chapter.imageAssetIds.length && <div className="chapter-illustrations">{chapter.imageAssetIds.map((id) => <figure key={id}><AssetImage assetId={id} assets={data.assets} alt={`Ilustração de ${chapter.title}`} /><button className="text-button danger-text" onClick={() => removeChapterImage(chapter, id)}>Remover ilustração</button><figcaption>ILUSTRAÇÃO · {chapter.title}</figcaption></figure>)}</div>}
                </> : <>
                  <div className="chapter-view-heading"><span className="chapter-index">{String(index + 1).padStart(2, '0')}</span><div><h2>{chapter.title || 'Capítulo sem título'}</h2>{chapter.subtitle && <p>{chapter.subtitle}</p>}</div></div>
                  <div className="chapter-render" onClick={(event) => {
                    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-entity-id]');
                    if (target?.dataset.entityId) openRealm(target.dataset.entityId);
                  }}><Suspense fallback={<div className="editor-loading">A abrir a crónica…</div>}><ReadOnlyChapter chapter={chapter} /></Suspense></div>
                  {!!chapter.imageAssetIds.length && <div className="chapter-illustrations">{chapter.imageAssetIds.map((id) => <figure key={id}><AssetImage assetId={id} assets={data.assets} alt={`Ilustração de ${chapter.title}`} /><figcaption>ILUSTRAÇÃO · {chapter.title}</figcaption></figure>)}</div>}
                </>}
              </article>)}
            </div> : <div className="empty-chapters"><span>✧</span><p>Seleciona um reino no atlas.</p><button className="button button-small" onClick={() => setScreen('atlas')}>Voltar ao atlas</button></div>}
            <div className="page-folio"><span>✧</span> {String(entities.indexOf(realm as ChronicleEntity) + 3).padStart(2, '0')} <span>✧</span></div>
          </> : <>
            <div className="page-running-head"><span>CHRONICA REGNORUM</span><span>IDENTIDADE</span><span>FOLIO {realm ? String(entities.indexOf(realm) + 2).padStart(2, '0') : '02'}</span></div>
            <div className="realm-info-scroll">
              <div className="realm-info-heading">
                <span className="eyebrow">REGISTO DE REINO</span>
                {editing ? <input className="realm-title-input" aria-label="Nome oficial do reino" value={realm?.title ?? ''} onChange={(event) => changeRealmField('title', event.target.value)} placeholder="Nome oficial do reino" /> : <h1>{realm?.title ?? 'Sem registo'}</h1>}
                {realm?.status === 'demonstration' && <span className="demo-chip">CONTEÚDO DE DEMONSTRAÇÃO</span>}
                {editing ? <input className="motto-input" aria-label="Lema oficial" value={realm?.motto ?? ''} onChange={(event) => changeRealmField('motto', event.target.value)} placeholder="Lema oficial" /> : realm?.motto && <p className="realm-motto">“{realm.motto}”</p>}
              </div>
              {realm && <>
                <div className="realm-info-identity">
                  <div className="realm-info-crest">
                    {realm.crestAssetId ? <AssetImage assetId={realm.crestAssetId} assets={data.assets} className="realm-crest" alt={`Brasão de ${realm.title}`} /> : <div className="empty-crest"><b>{realm.title.slice(0, 1)}</b></div>}
                    <span className="crest-caption">BRASÃO</span>
                  </div>
                  <div className="realm-facts">
                    <h2>DADOS DO REINO</h2>
                    <Fact label="Capital" value={realm.capital} editing={editing} onChange={(value) => changeRealmField('capital', value)} />
                    <Fact label="Monarca" value={realm.monarch} editing={editing} onChange={(value) => changeRealmField('monarch', value)} />
                    <Fact label="Dinastia" value={realm.dynasty} editing={editing} onChange={(value) => changeRealmField('dynasty', value)} />
                    <Fact label="Governo" value={realm.government} editing={editing} onChange={(value) => changeRealmField('government', value)} />
                    <Fact label="População" value={realm.population} editing={editing} onChange={(value) => changeRealmField('population', value)} />
                    <Fact label="Religião" value={realm.religion} editing={editing} onChange={(value) => changeRealmField('religion', value)} />
                    <Fact label="Língua" value={realm.language} editing={editing} onChange={(value) => changeRealmField('language', value)} />
                    <Fact label="Símbolos" value={realm.symbols} editing={editing} onChange={(value) => changeRealmField('symbols', value)} />
                  </div>
                </div>
                {editing && <div className="image-upload-row">
                  <label className="button button-small"><Icon name="image" />Brasão<input type="file" accept="image/*" onChange={(event) => addImageToRealm('crestAssetId', event.target.files?.[0])} /></label>
                  {realm.crestAssetId && <button className="text-button danger-text" onClick={() => void removeRealmImage('crestAssetId')}>Remover brasão</button>}
                  <label className="button button-small"><Icon name="image" />Bandeira<input type="file" accept="image/*" onChange={(event) => addImageToRealm('flagAssetId', event.target.files?.[0])} /></label>
                  {realm.flagAssetId && <button className="text-button danger-text" onClick={() => void removeRealmImage('flagAssetId')}>Remover bandeira</button>}
                </div>}
                <div className="realm-chapter-links"><span className="eyebrow">NA CRÓNICA</span>{realm.chapters.length ? realm.chapters.map((chapter, index) => <button key={chapter.id} onClick={() => { setChapterId(chapter.id); setMobilePage('chronicle'); }}><span>{String(index + 1).padStart(2, '0')}</span>{chapter.title || 'Capítulo sem título'}<b>→</b></button>) : <p>Ainda sem capítulos.</p>}</div>
              </>}
              <div className="page-folio"><span>—</span> {String(entities.indexOf(realm as ChronicleEntity) + 2).padStart(2, '0')} <span>—</span></div>
            </div>
          </>}
        </div>

        <div className="book-gutter" aria-hidden="true" />
        <div className="book-spine-shadow" aria-hidden="true" />
      </section>}

      {screen !== 'cover' && editing && <aside className="editor-side-rail" aria-label="Ferramentas de edição">
        <button className="editor-rail-seal" type="button" onClick={() => handleDeskAction('cover')} aria-label="Voltar à capa" title="Voltar à capa"><span>E</span><small>CAPA</small></button>
        <div className="editor-rail-divider" aria-hidden="true" />
        <button className="editor-rail-btn" type="button" onClick={() => handleDeskAction('archives')} title="Backups e importação">
          <Icon name="archive" /><span>Arquivos</span>
        </button>
        {screen === 'atlas' ? <>
          <button className={`editor-rail-btn${isIndexOpen ? ' is-active' : ''}`} type="button" onClick={() => handleDeskAction('toggle-index')}>
            <Icon name={isIndexOpen ? 'atlas' : 'book'} /><span>{isIndexOpen ? 'Ver mapa' : 'Índice'}</span>
          </button>
          <button className="editor-rail-btn" type="button" onClick={() => handleDeskAction('new-realm')}>
            <Icon name="plus" /><span>Novo reino</span>
          </button>
          <button className="editor-rail-btn is-primary" type="button" onClick={() => setEditing(false)}>
            <Icon name="check" /><span>Concluir mapa</span>
          </button>
        </> : <>
          <button className="editor-rail-btn" type="button" onClick={() => handleDeskAction('atlas')}>
            <Icon name="atlas" /><span>Atlas</span>
          </button>
          <button className={`editor-rail-btn${mobilePage === 'chronicle' ? ' is-active' : ''}`} type="button" onClick={() => handleDeskAction('toggle-chronicle')}>
            <Icon name={mobilePage === 'chronicle' ? 'bookmark' : 'book'} /><span>{mobilePage === 'chronicle' ? 'Ficha' : 'Crónica'}</span>
          </button>
          <button className="editor-rail-btn is-danger" type="button" onClick={() => setModal('delete-confirm')}>
            <Icon name="trash" /><span>Remover</span>
          </button>
          <button className="editor-rail-btn is-primary" type="button" onClick={() => setEditing(false)}>
            <Icon name="check" /><span>Concluído</span>
          </button>
        </>}
      </aside>}

      {screen !== 'cover' && !editing && isVerticalMode && <nav className="mobile-floating-dock" aria-label="Navegação do códice">
        <button className="mobile-dock-btn is-seal" type="button" onClick={() => handleDeskAction('cover')} aria-label="Voltar à capa"><span className="mobile-dock-seal">E</span><span>Capa</span></button>
        <button className="mobile-dock-btn" type="button" onClick={() => handleDeskAction('archives')} aria-label="Backups e importação"><Icon name="archive" /><span>Arquivos</span></button>
        {screen === 'atlas' ? <>
          <button className="mobile-dock-btn" type="button" onClick={() => handleDeskAction('edit-atlas')}><Icon name="edit" /><span>Fronteiras</span></button>
          <button className={`mobile-dock-btn${isIndexOpen ? ' is-active' : ''}`} type="button" onClick={() => handleDeskAction('toggle-index')}><Icon name={isIndexOpen ? 'atlas' : 'book'} /><span>{isIndexOpen ? 'Mapa' : 'Índice'}</span></button>
          <button className="mobile-dock-btn is-primary" type="button" onClick={() => handleDeskAction('new-realm')}><Icon name="plus" /><span>Novo</span></button>
        </> : <>
          <button className="mobile-dock-btn" type="button" onClick={() => handleDeskAction('atlas')}><Icon name="atlas" /><span>Atlas</span></button>
          <button className={`mobile-dock-btn${mobilePage === 'chronicle' ? ' is-active' : ''}`} type="button" onClick={() => handleDeskAction('toggle-chronicle')}><Icon name={mobilePage === 'chronicle' ? 'bookmark' : 'book'} /><span>{mobilePage === 'chronicle' ? 'Ficha' : 'Crónica'}</span></button>
          <button className="mobile-dock-btn is-primary" type="button" onClick={() => handleDeskAction('edit-realm')}><Icon name="edit" /><span>Editar</span></button>
        </>}
      </nav>}

      {screen !== 'cover' && <div className={`floating-save-status ${saveState}`} aria-live="polite" title={[saveMessage, storageUsage, storagePersisted === false ? 'armazenamento temporário' : ''].filter(Boolean).join(' · ')}>
        <i aria-hidden="true" />
        <span>{saveMessage}</span>
        {screen === 'realm' && !editing && realm?.status === 'demonstration' && <em className="floating-demo-tag">DEMONSTRAÇÃO</em>}
      </div>}
    </main>

    {modal && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}>
      <section className="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <button className="modal-close icon-button" onClick={() => setModal(null)} aria-label="Fechar"><Icon name="close" /></button>
        {modal === 'archives' && <>
          <span className="eyebrow">ARQUIVO LOCAL</span><h2 id="modal-title">Backups e dados</h2>
          <p className="modal-intro">A tua crónica vive neste navegador. Exporta um pacote para guardar uma cópia independente.</p>
          <div className="archive-actions">
            <button className="button button-gold" onClick={() => void exportCurrent()}><Icon name="download" />Exportar pacote .eudorya</button>
            <button className="button button-outline" onClick={() => importInput.current?.click()}><Icon name="upload" />Importar pacote</button>
            <input ref={importInput} className="visually-hidden" type="file" accept=".eudorya,.zip,application/zip" onChange={(event) => void chooseImport(event.target.files?.[0])} />
          </div>
          <div className="snapshot-section"><h3>Snapshots anteriores à importação</h3>{snapshots.length ? snapshots.map((snapshot) => <div className="snapshot-row" key={snapshot.id}><div><strong>{new Date(snapshot.createdAt).toLocaleString('pt-PT')}</strong><small>{snapshot.entityCount} registos · guardado neste navegador</small></div><button className="button button-small" onClick={() => exportSnapshot(snapshot)}><Icon name="download" />Exportar</button></div>) : <p className="snapshot-empty">Ainda não foi criado nenhum snapshot de importação.</p>}</div>
          <div className="storage-footnote"><Icon name="info" /><span>{storageUsage ? `${storageUsage} · ` : ''}{storagePersisted === true ? 'O navegador autorizou armazenamento persistente.' : storagePersisted === false ? 'O navegador não garantiu armazenamento persistente. Mantém exportações .eudorya atualizadas.' : 'O armazenamento persistente não está disponível neste navegador.'}</span></div>
        </>}
        {modal === 'import-confirm' && <>
          <span className="eyebrow">SUBSTITUIR ARQUIVO</span><h2 id="modal-title">Importar esta crónica?</h2>
          <p className="modal-intro">O pacote passou a validação. A importação substituirá os registos e imagens atuais por {pendingImport?.entities.length ?? 0} registos e {pendingImport?.assets.length ?? 0} imagens. Será criado um snapshot local dos dados atuais.</p>
          <div className="modal-actions"><button className="button button-outline" onClick={() => { setModal(null); setPendingImport(null); }}>Cancelar</button><button className="button button-gold" onClick={() => void confirmImport()}>Criar snapshot e importar</button></div>
        </>}
        {modal === 'delete-confirm' && <>
          <span className="eyebrow">ALTERAR O ARQUIVO</span><h2 id="modal-title">Remover este reino?</h2>
          <p className="modal-intro">“{realm?.title}” será removido. Referências a este reino noutros capítulos serão convertidas em texto para não ficarem quebradas.</p>
          <div className="modal-actions"><button className="button button-outline" onClick={() => setModal(null)}>Manter registo</button><button className="button button-danger" onClick={() => void handleDeleteRealm()}>Remover reino</button></div>
        </>}
      </section>
    </div>}
    {notice && <div className="toast" role="status">{notice}</div>}
  </div>;
}

function Fact({ label, value, editing, onChange }: { label: string; value: string; editing: boolean; onChange: (value: string) => void }) {
  return <div className="fact-row"><span>{label}</span>{editing ? <input value={value} onChange={(event) => onChange(event.target.value)} aria-label={label} placeholder="Por registar" /> : <strong>{value || <em>Por registar</em>}</strong>}</div>;
}

export default App;

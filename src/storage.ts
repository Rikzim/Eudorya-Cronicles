import { createDemoRealm, EUDORYA_MAP_ASSET_ID, makeId, nowIso, validateChronicleData, type AssetRecord, type ChronicleArchiveManifest, type ChronicleData, type ChronicleEntity, type MapRegionLink, type SnapshotRecord } from './model';

const DB_NAME = 'eudorya-world-chronicle';
const DB_VERSION = 3;
const STORES = { entities: 'entities', assets: 'assets', snapshots: 'snapshots', meta: 'meta', mapRegions: 'mapRegions' } as const;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORES.entities)) db.createObjectStore(STORES.entities, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORES.assets)) db.createObjectStore(STORES.assets, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORES.snapshots)) db.createObjectStore(STORES.snapshots, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORES.meta)) db.createObjectStore(STORES.meta, { keyPath: 'key' });
      if (!db.objectStoreNames.contains(STORES.mapRegions)) db.createObjectStore(STORES.mapRegions, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Não foi possível abrir o arquivo local da crónica.'));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Falha ao aceder aos dados locais.'));
  });
}

async function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('Não foi possível guardar as alterações.'));
    transaction.onabort = () => reject(transaction.error ?? new Error('A gravação foi cancelada.'));
  });
}

async function withDb<T>(run: (db: IDBDatabase) => Promise<T>): Promise<T> {
  const db = await openDb();
  try { return await run(db); } finally { db.close(); }
}

export async function initializeChronicle(): Promise<ChronicleData> {
  return withDb(async (db) => {
    const existingMapTx = db.transaction(STORES.assets, 'readonly');
    const existingMap = await requestResult(existingMapTx.objectStore(STORES.assets).get(EUDORYA_MAP_ASSET_ID)) as AssetRecord | undefined;
    await transactionDone(existingMapTx);
    if (!existingMap) {
      const mapResponse = await fetch(new URL('./assets/eudorya-map.png', import.meta.url));
      if (!mapResponse.ok) throw new Error('Não foi possível abrir o mapa de Eudorya incluído na aplicação.');
      const mapBlob = await mapResponse.blob();
      const mapAsset: AssetRecord = { id: EUDORYA_MAP_ASSET_ID, name: 'Mapa original de Eudorya.png', mimeType: mapBlob.type || 'image/png', size: mapBlob.size, blob: mapBlob, createdAt: nowIso() };
      const mapTx = db.transaction(STORES.assets, 'readwrite');
      mapTx.objectStore(STORES.assets).put(mapAsset);
      await transactionDone(mapTx);
    }
    const tx = db.transaction([STORES.entities, STORES.meta], 'readwrite');
    const meta = tx.objectStore(STORES.meta);
    const initialized = await requestResult(meta.get('initialized'));
    if (!initialized) {
      const count = await requestResult(tx.objectStore(STORES.entities).count());
      if (count === 0) tx.objectStore(STORES.entities).put(createDemoRealm());
      meta.put({ key: 'initialized', value: true });
    }
    await transactionDone(tx);
    return readChronicleFromDb(db);
  });
}

async function readChronicleFromDb(db: IDBDatabase): Promise<ChronicleData> {
  const tx = db.transaction([STORES.entities, STORES.assets, STORES.mapRegions], 'readonly');
  const [entities, assets, mapRegions] = await Promise.all([
    requestResult(tx.objectStore(STORES.entities).getAll()),
    requestResult(tx.objectStore(STORES.assets).getAll()),
    requestResult(tx.objectStore(STORES.mapRegions).getAll()),
  ]);
  await transactionDone(tx);
  return { schemaVersion: 1, entities, assets, mapRegions, updatedAt: nowIso() };
}

export async function readChronicle(): Promise<ChronicleData> {
  return withDb(readChronicleFromDb);
}

export async function saveEntity(entity: ChronicleEntity): Promise<void> {
  return withDb(async (db) => {
    const tx = db.transaction(STORES.entities, 'readwrite');
    tx.objectStore(STORES.entities).put({ ...entity, updatedAt: nowIso() });
    await transactionDone(tx);
  });
}

export async function deleteEntity(id: string): Promise<void> {
  return withDb(async (db) => {
    const tx = db.transaction(STORES.entities, 'readwrite');
    tx.objectStore(STORES.entities).delete(id);
    await transactionDone(tx);
  });
}

export async function saveAsset(file: File): Promise<AssetRecord> {
  const asset: AssetRecord = { id: makeId('asset'), name: file.name, mimeType: file.type || 'application/octet-stream', size: file.size, blob: file, createdAt: nowIso() };
  return withDb(async (db) => {
    const tx = db.transaction(STORES.assets, 'readwrite');
    tx.objectStore(STORES.assets).put(asset);
    await transactionDone(tx);
    return asset;
  });
}

export async function getAsset(id: string): Promise<AssetRecord | undefined> {
  return withDb(async (db) => {
    const tx = db.transaction(STORES.assets, 'readonly');
    const result = await requestResult(tx.objectStore(STORES.assets).get(id));
    await transactionDone(tx);
    return result;
  });
}

export async function saveMapRegionLink(link: MapRegionLink): Promise<void> {
  return withDb(async (db) => {
    const tx = db.transaction(STORES.mapRegions, 'readwrite');
    const store = tx.objectStore(STORES.mapRegions);
    const done = transactionDone(tx);
    const request = store.getAll();
    request.onsuccess = () => {
      const previousLinks = request.result as MapRegionLink[];
      previousLinks.forEach((previous) => {
        if (previous.entityId === link.entityId && previous.mapAssetId === link.mapAssetId && previous.points && previous.id !== link.id) {
          store.delete(previous.id);
        }
      });
      store.put(link);
    };
    await done;
  });
}

export async function deleteMapRegionLink(id: string): Promise<void> {
  return withDb(async (db) => {
    const tx = db.transaction(STORES.mapRegions, 'readwrite');
    tx.objectStore(STORES.mapRegions).delete(id);
    await transactionDone(tx);
  });
}

export async function deleteAssetIfUnused(id: string): Promise<boolean> {
  return withDb(async (db) => {
    const tx = db.transaction([STORES.entities, STORES.assets], 'readwrite');
    const entities = await requestResult(tx.objectStore(STORES.entities).getAll()) as ChronicleEntity[];
    const used = entities.some((entity) => entity.kind === 'realm'
      ? entity.crestAssetId === id || entity.flagAssetId === id || entity.chapters.some((chapter) => chapter.imageAssetIds.includes(id) || chapter.backgroundAssetId === id)
      : entity.kind === 'person' ? entity.portraitAssetId === id
        : entity.kind === 'dynasty' ? entity.crestAssetId === id
          : entity.kind === 'heraldry' ? entity.assetId === id : false);
    if (!used) tx.objectStore(STORES.assets).delete(id);
    await transactionDone(tx);
    return !used;
  });
}

export async function exportArchive(data?: ChronicleData): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const chronicle = data ?? await readChronicle();
  const zip = new JSZip();
  const manifest: ChronicleArchiveManifest = { format: 'eudorya-chronicle', version: 1, createdAt: nowIso(), assetCount: chronicle.assets.length, entityCount: chronicle.entities.length, mapRegionCount: chronicle.mapRegions.length };
  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  const entityData = chronicle.entities;
  zip.file('chronicle.json', JSON.stringify({ schemaVersion: 1, entities: entityData, updatedAt: chronicle.updatedAt }, null, 2));
  zip.file('map-regions.json', JSON.stringify(chronicle.mapRegions, null, 2));
  zip.file('assets.json', JSON.stringify(chronicle.assets.map(({ id, name, mimeType, size, createdAt }) => ({ id, name, mimeType, size, createdAt })), null, 2));
  for (const asset of chronicle.assets) zip.file(`assets/${asset.id}`, asset.blob);
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

export async function validateArchive(file: File): Promise<ChronicleData> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(file);
  const manifestFile = zip.file('manifest.json');
  const dataFile = zip.file('chronicle.json');
  const assetIndexFile = zip.file('assets.json');
  const mapRegionsFile = zip.file('map-regions.json');
  if (!manifestFile || !dataFile || !assetIndexFile || !mapRegionsFile) throw new Error('O pacote não contém o manifesto, os dados, o índice de imagens ou as regiões do mapa.');
  let manifest: ChronicleArchiveManifest;
  let raw: unknown;
  let assetIndex: Array<Pick<AssetRecord, 'id' | 'name' | 'mimeType' | 'size' | 'createdAt'>>;
  let mapRegions: unknown;
  try {
    manifest = JSON.parse(await manifestFile.async('string')) as ChronicleArchiveManifest;
    raw = JSON.parse(await dataFile.async('string')) as unknown;
    assetIndex = JSON.parse(await assetIndexFile.async('string')) as typeof assetIndex;
    mapRegions = JSON.parse(await mapRegionsFile.async('string')) as unknown;
  } catch { throw new Error('O pacote contém JSON inválido.'); }
  if (manifest.format !== 'eudorya-chronicle' || manifest.version !== 1) throw new Error('Este pacote Eudorya não é suportado.');
  if (!raw || typeof raw !== 'object') throw new Error('O pacote não contém dados válidos.');
  const input = raw as { schemaVersion?: number; entities?: ChronicleEntity[]; updatedAt?: string };
  if (!Array.isArray(input.entities) || !Array.isArray(assetIndex) || !Array.isArray(mapRegions)) throw new Error('A lista de entidades, imagens ou regiões do mapa está em falta.');
  const assetIds = new Set(assetIndex.map((asset) => asset.id));
  const assets: AssetRecord[] = [];
  for (const metadata of assetIndex) {
    const entry = zip.file(`assets/${metadata.id}`);
    if (!entry) throw new Error(`O pacote não inclui a imagem ${metadata.name}.`);
    const rawBlob = await entry.async('blob');
    const blob = new Blob([rawBlob], { type: metadata.mimeType });
    if (blob.size !== metadata.size) throw new Error(`A imagem ${metadata.name} está incompleta.`);
    assets.push({ ...metadata, blob });
  }
  if (manifest.entityCount !== input.entities.length || manifest.assetCount !== assetIds.size || manifest.mapRegionCount !== mapRegions.length) throw new Error('A contagem indicada no manifesto não corresponde ao conteúdo do pacote.');
  return validateChronicleData({ schemaVersion: input.schemaVersion, entities: input.entities, assets, mapRegions, updatedAt: input.updatedAt });
}

export async function createPreImportSnapshot(data: ChronicleData): Promise<SnapshotRecord> {
  const archive = await exportArchive(data);
  const record: SnapshotRecord = { id: makeId('snapshot'), createdAt: nowIso(), name: 'Antes da importação', archive, entityCount: data.entities.length };
  return withDb(async (db) => {
    const tx = db.transaction(STORES.snapshots, 'readwrite');
    const store = tx.objectStore(STORES.snapshots);
    store.put(record);
    const all = await requestResult(store.getAll()) as SnapshotRecord[];
    all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    for (const old of all.slice(5)) store.delete(old.id);
    await transactionDone(tx);
    return record;
  });
}

export async function listSnapshots(): Promise<SnapshotRecord[]> {
  return withDb(async (db) => {
    const tx = db.transaction(STORES.snapshots, 'readonly');
    const records = await requestResult(tx.objectStore(STORES.snapshots).getAll()) as SnapshotRecord[];
    await transactionDone(tx);
    return records.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  });
}

export async function replaceChronicle(data: ChronicleData): Promise<void> {
  return withDb(async (db) => {
    const tx = db.transaction([STORES.entities, STORES.assets, STORES.mapRegions], 'readwrite');
    const entities = tx.objectStore(STORES.entities);
    const assets = tx.objectStore(STORES.assets);
    const mapRegions = tx.objectStore(STORES.mapRegions);
    entities.clear(); assets.clear(); mapRegions.clear();
    data.entities.forEach((entity) => entities.put(entity));
    data.assets.forEach((asset) => assets.put(asset));
    data.mapRegions.forEach((region) => mapRegions.put(region));
    await transactionDone(tx);
  });
}

export async function requestPersistentStorage(): Promise<boolean | null> {
  if (!navigator.storage?.persist) return null;
  try { return await navigator.storage.persist(); } catch { return false; }
}

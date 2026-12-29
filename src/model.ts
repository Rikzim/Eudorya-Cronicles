import type { JSONContent } from '@tiptap/core';

export type EntityKind = 'realm' | 'person' | 'dynasty' | 'event' | 'place' | 'religion' | 'culture' | 'heraldry';
export type ContentStatus = 'demonstration' | 'official';

export interface EntityBase {
  id: string;
  kind: EntityKind;
  title: string;
  slug: string;
  status: ContentStatus;
  createdAt: string;
  updatedAt: string;
  relatedEntityIds: string[];
}

export interface Chapter {
  id: string;
  title: string;
  subtitle: string;
  body: JSONContent;
  imageAssetIds: string[];
  pageLayout?: 'classic' | 'illustrated';
  backgroundAssetId?: string | null;
}

export interface Realm extends EntityBase {
  kind: 'realm';
  motto: string;
  capital: string;
  monarch: string;
  dynasty: string;
  government: string;
  population: string;
  religion: string;
  language: string;
  symbols: string;
  crestAssetId: string | null;
  flagAssetId: string | null;
  chapters: Chapter[];
}

export interface Person extends EntityBase {
  kind: 'person';
  fullName: string;
  titles: string[];
  portraitAssetId: string | null;
  biography: JSONContent;
  birthDate: string;
  deathDate: string;
}

export interface Dynasty extends EntityBase {
  kind: 'dynasty';
  houseName: string;
  founderEntityId: string | null;
  crestAssetId: string | null;
  foundedDate: string;
  summary: JSONContent;
}

export interface HistoricalEvent extends EntityBase {
  kind: 'event';
  eventType: string;
  dateLabel: string;
  summary: JSONContent;
}

export interface Place extends EntityBase {
  kind: 'place';
  placeType: string;
  realmId: string | null;
  summary: JSONContent;
}

export interface ReligionEntry extends EntityBase {
  kind: 'religion';
  summary: JSONContent;
  associatedRealmIds: string[];
}

export interface CultureEntry extends EntityBase {
  kind: 'culture';
  summary: JSONContent;
  associatedRealmIds: string[];
}

export interface HeraldryEntry extends EntityBase {
  kind: 'heraldry';
  blazon: string;
  motto: string;
  assetId: string | null;
  subjectEntityId: string | null;
}

export type ChronicleEntity = Realm | Person | Dynasty | HistoricalEvent | Place | ReligionEntry | CultureEntry | HeraldryEntry;

export interface AssetRecord {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  blob: Blob;
  createdAt: string;
}

export interface ChronicleData {
  schemaVersion: 1;
  entities: ChronicleEntity[];
  assets: AssetRecord[];
  mapRegions: MapRegionLink[];
  updatedAt: string;
}

export interface MapRegionLink {
  id: string;
  mapAssetId: string;
  regionElementId: string;
  entityId: string;
  points?: Array<{ x: number; y: number }>;
}

export const EUDORYA_MAP_ASSET_ID = 'asset-eudorya-original-map';

export interface ChronicleArchiveManifest {
  format: 'eudorya-chronicle';
  version: 1;
  createdAt: string;
  assetCount: number;
  entityCount: number;
  mapRegionCount: number;
}

export interface SnapshotRecord {
  id: string;
  createdAt: string;
  name: string;
  archive: Blob;
  entityCount: number;
}

export const nowIso = () => new Date().toISOString();

export function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

export function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'registo';
}

export function emptyChapter(): Chapter {
  return {
    id: makeId('chapter'),
    title: 'Novo capítulo',
    subtitle: '',
    body: { type: 'doc', content: [{ type: 'paragraph' }] },
    imageAssetIds: [],
    pageLayout: 'classic',
    backgroundAssetId: null,
  };
}

export function createDemoRealm(): Realm {
  const timestamp = nowIso();
  return {
    id: 'realm-demonstration',
    kind: 'realm',
    title: 'Reino de Demonstração',
    slug: 'reino-de-demonstracao',
    status: 'demonstration',
    createdAt: timestamp,
    updatedAt: timestamp,
    motto: 'Modelo de conteúdo — substituir pela informação oficial',
    capital: '',
    monarch: '',
    dynasty: '',
    government: '',
    population: '',
    religion: '',
    language: '',
    symbols: '',
    crestAssetId: null,
    flagAssetId: null,
    chapters: [
      {
        id: 'chapter-demonstration',
        title: 'Como usar esta página',
        subtitle: 'Texto de demonstração, sem lore oficial',
        body: {
          type: 'doc',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Este registo serve apenas para demonstrar a estrutura de uma crónica. Podes substituir este texto, acrescentar capítulos e remover o reino de demonstração quando começares a introduzir o cânone de Eudorya.' }] },
            { type: 'paragraph', content: [{ type: 'text', text: 'Nenhuma geografia, fronteira ou história oficial foi criada neste exemplo.' }] },
          ],
        },
        imageAssetIds: [],
      },
    ],
    relatedEntityIds: [],
  };
}

export function isRealm(value: unknown): value is Realm {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<Realm>;
  return candidate.kind === 'realm'
    && typeof candidate.id === 'string'
    && typeof candidate.title === 'string'
    && typeof candidate.slug === 'string'
    && Array.isArray(candidate.relatedEntityIds)
    && Array.isArray(candidate.chapters)
    && candidate.chapters.every((chapter) => chapter && typeof chapter.id === 'string' && typeof chapter.title === 'string' && chapter.body?.type === 'doc' && Array.isArray(chapter.imageAssetIds)
      && (chapter.pageLayout === undefined || chapter.pageLayout === 'classic' || chapter.pageLayout === 'illustrated')
      && (chapter.backgroundAssetId === undefined || chapter.backgroundAssetId === null || typeof chapter.backgroundAssetId === 'string'));
}

function isDocument(value: unknown): value is JSONContent {
  return Boolean(value && typeof value === 'object' && (value as JSONContent).type === 'doc' && Array.isArray((value as JSONContent).content));
}

export function isChronicleEntity(value: unknown): value is ChronicleEntity {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<ChronicleEntity>;
  const baseValid = typeof candidate.id === 'string'
    && typeof candidate.title === 'string'
    && typeof candidate.slug === 'string'
    && (candidate.status === 'demonstration' || candidate.status === 'official')
    && typeof candidate.createdAt === 'string'
    && typeof candidate.updatedAt === 'string'
    && Array.isArray(candidate.relatedEntityIds)
    && candidate.relatedEntityIds.every((id) => typeof id === 'string');
  if (!baseValid) return false;
  switch (candidate.kind) {
    case 'realm': return isRealm(value);
    case 'person': return typeof candidate.fullName === 'string' && Array.isArray(candidate.titles) && (candidate.portraitAssetId === null || typeof candidate.portraitAssetId === 'string') && isDocument(candidate.biography);
    case 'dynasty': return typeof candidate.houseName === 'string' && (candidate.founderEntityId === null || typeof candidate.founderEntityId === 'string') && (candidate.crestAssetId === null || typeof candidate.crestAssetId === 'string') && isDocument(candidate.summary);
    case 'event': return typeof candidate.eventType === 'string' && typeof candidate.dateLabel === 'string' && isDocument(candidate.summary);
    case 'place': return typeof candidate.placeType === 'string' && (candidate.realmId === null || typeof candidate.realmId === 'string') && isDocument(candidate.summary);
    case 'religion': return isDocument(candidate.summary) && Array.isArray(candidate.associatedRealmIds);
    case 'culture': return isDocument(candidate.summary) && Array.isArray(candidate.associatedRealmIds);
    case 'heraldry': return typeof candidate.blazon === 'string' && typeof candidate.motto === 'string' && (candidate.assetId === null || typeof candidate.assetId === 'string') && (candidate.subjectEntityId === null || typeof candidate.subjectEntityId === 'string');
    default: return false;
  }
}

export function validateChronicleData(value: unknown): ChronicleData {
  if (!value || typeof value !== 'object') throw new Error('O ficheiro não contém uma crónica válida.');
  const data = value as Partial<ChronicleData>;
  if (data.schemaVersion !== 1 || !Array.isArray(data.entities) || !Array.isArray(data.assets) || !Array.isArray(data.mapRegions)) {
    throw new Error('A versão ou a estrutura dos dados não é suportada.');
  }
  if (!data.entities.every(isChronicleEntity)) throw new Error('Foi encontrada uma entidade ou capítulo inválido.');
  if (!data.assets.every((asset) => asset && typeof asset.id === 'string' && asset.blob instanceof Blob)) {
    throw new Error('Foi encontrado um recurso de imagem inválido.');
  }
  const entityIds = new Set(data.entities.map((entity) => entity.id));
  const assetIds = new Set(data.assets.map((asset) => asset.id));
  if (entityIds.size !== data.entities.length || assetIds.size !== data.assets.length) throw new Error('O ficheiro contém IDs duplicados.');
  for (const entity of data.entities) {
    const referencedAssets = entity.kind === 'realm'
      ? [...(entity.crestAssetId ? [entity.crestAssetId] : []), ...(entity.flagAssetId ? [entity.flagAssetId] : []), ...entity.chapters.flatMap((chapter) => [...chapter.imageAssetIds, ...(chapter.backgroundAssetId ? [chapter.backgroundAssetId] : [])])]
      : entity.kind === 'person' ? (entity.portraitAssetId ? [entity.portraitAssetId] : [])
        : entity.kind === 'dynasty' ? (entity.crestAssetId ? [entity.crestAssetId] : [])
          : entity.kind === 'heraldry' ? (entity.assetId ? [entity.assetId] : []) : [];
    for (const id of referencedAssets) {
      if (!assetIds.has(id)) throw new Error(`O registo “${entity.title}” referencia uma imagem em falta.`);
    }
    for (const id of entity.relatedEntityIds) if (!entityIds.has(id)) throw new Error(`O registo “${entity.title}” contém uma referência em falta.`);
    for (const linkedId of entity.kind === 'dynasty' ? [entity.founderEntityId] : entity.kind === 'place' ? [entity.realmId] : entity.kind === 'heraldry' ? [entity.subjectEntityId] : entity.kind === 'religion' || entity.kind === 'culture' ? entity.associatedRealmIds : []) {
      if (linkedId && !entityIds.has(linkedId)) throw new Error(`O registo “${entity.title}” referencia uma entidade em falta.`);
    }
    const chapters = entity.kind === 'realm' ? entity.chapters : [];
    for (const chapter of chapters) {
      const visit = (node: JSONContent) => {
        if (node.type === 'chronicleReference' && typeof node.attrs?.entityId === 'string' && !entityIds.has(node.attrs.entityId)) {
          throw new Error(`O capítulo “${chapter.title}” referencia um registo em falta.`);
        }
        node.content?.forEach(visit);
      };
      visit(chapter.body);
    }
  }
  const regionIds = new Set<string>();
  for (const region of data.mapRegions) {
    if (!region || typeof region.id !== 'string' || typeof region.mapAssetId !== 'string' || typeof region.regionElementId !== 'string' || typeof region.entityId !== 'string') {
      throw new Error('Foi encontrada uma associação de mapa inválida.');
    }
    if (regionIds.has(region.id)) throw new Error('O ficheiro contém IDs de região duplicados.');
    if (!assetIds.has(region.mapAssetId) || !entityIds.has(region.entityId)) throw new Error('Uma região do mapa referencia um recurso ou reino em falta.');
    if (region.points && (!Array.isArray(region.points) || region.points.length < 3 || region.points.some((point) => !point || !Number.isFinite(point.x) || !Number.isFinite(point.y) || point.x < 0 || point.x > 1000 || point.y < 0 || point.y > 1000))) {
      throw new Error('Uma fronteira do mapa contém pontos inválidos.');
    }
    regionIds.add(region.id);
  }
  return { schemaVersion: 1, entities: data.entities, assets: data.assets, mapRegions: data.mapRegions, updatedAt: data.updatedAt ?? nowIso() };
}

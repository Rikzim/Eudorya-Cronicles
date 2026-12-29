import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type WheelEvent } from 'react';
import { EUDORYA_MAP_ASSET_ID, makeId, type AssetRecord, type MapRegionLink, type Realm } from './model';
import { getAsset } from './storage';

type Point = { x: number; y: number };

export function MapCanvas({ assets, regions, realms, selectedRealmId, allowEdit, spread = false, onOpenRealm, onSaveRegion, onDeleteRegion }: {
  assets: AssetRecord[];
  regions: MapRegionLink[];
  realms: Realm[];
  selectedRealmId: string | null;
  allowEdit: boolean;
  spread?: boolean;
  onOpenRealm: (id: string) => void;
  onSaveRegion: (region: MapRegionLink) => Promise<void>;
  onDeleteRegion: (id: string) => Promise<void>;
}) {
  const [mapUrl, setMapUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [drawRealmId, setDrawRealmId] = useState('');
  const [draftPoints, setDraftPoints] = useState<Point[]>([]);
  const [hoveredRegionId, setHoveredRegionId] = useState<string | null>(null);
  const [pinImages, setPinImages] = useState<Record<string, string>>({});
  const mapRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<{ x: number; y: number; offsetX: number; offsetY: number } | null>(null);
  const currentRegion = regions.find((region) => region.entityId === selectedRealmId && region.points);
  const imageAsset = assets.find((asset) => asset.id === EUDORYA_MAP_ASSET_ID);
  const bannerAssetIdsKey = realms.map((realm) => realm.flagAssetId ?? '').join('|');

  useEffect(() => {
    let active = true;
    let created: string | null = null;
    if (!imageAsset) { setMapUrl(null); return () => { active = false; }; }
    void getAsset(imageAsset.id).then((stored) => {
      if (!active || !stored) return;
      created = URL.createObjectURL(stored.blob);
      setMapUrl(created);
    }).catch(() => setMapUrl(null));
    return () => { active = false; if (created) URL.revokeObjectURL(created); };
  }, [imageAsset]);

  useEffect(() => {
    const neededIds = new Set(realms.map((realm) => realm.flagAssetId).filter((id): id is string => Boolean(id)));
    const created: string[] = [];
    const next: Record<string, string> = {};
    assets.forEach((asset) => {
      if (!neededIds.has(asset.id)) return;
      const url = URL.createObjectURL(asset.blob);
      created.push(url);
      next[asset.id] = url;
    });
    setPinImages(next);
    return () => created.forEach((url) => URL.revokeObjectURL(url));
  }, [assets, bannerAssetIdsKey]);

  const pointString = (points: Point[]) => points.map((point) => `${point.x},${point.y}`).join(' ');
  const updateZoom = (change: number) => setZoom((current) => Math.min(4, Math.max(1, Number((current + change).toFixed(2)))));
  const resetView = () => { setZoom(1); setOffset({ x: 0, y: 0 }); };
  const cancelDrawing = () => { setDrawRealmId(''); setDraftPoints([]); };
  const beginDrawing = () => {
    if (!realms.length) return;
    setDrawRealmId(selectedRealmId && realms.some((realm) => realm.id === selectedRealmId) ? selectedRealmId : realms[0].id);
    setDraftPoints([]);
    resetView();
  };

  const addPoint = (event: MouseEvent<SVGRectElement>) => {
    if (!drawRealmId || !mapRef.current) return;
    const bounds = mapRef.current.getBoundingClientRect();
    setDraftPoints((current) => [...current, {
      x: Math.round(Math.min(1000, Math.max(0, ((event.clientX - bounds.left) / bounds.width) * 1000))),
      y: Math.round(Math.min(1000, Math.max(0, ((event.clientY - bounds.top) / bounds.height) * 1000))),
    }]);
  };

  const saveBoundary = async () => {
    if (!drawRealmId || draftPoints.length < 3) return;
    const existing = regions.find((region) => region.entityId === drawRealmId && region.points);
    await onSaveRegion({
      id: existing?.id ?? makeId('region'),
      mapAssetId: EUDORYA_MAP_ASSET_ID,
      regionElementId: existing?.regionElementId ?? `drawn-${drawRealmId}`,
      entityId: drawRealmId,
      points: draftPoints,
    });
    cancelDrawing();
  };

  const startPan = (event: PointerEvent<HTMLDivElement>) => {
    if (drawRealmId || event.button !== 0 || (event.target as HTMLElement).closest('.map-toolbar, polygon, .map-region-pin')) return;
    dragStart.current = { x: event.clientX, y: event.clientY, offsetX: offset.x, offsetY: offset.y };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };
  const movePan = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragStart.current) return;
    setOffset({ x: dragStart.current.offsetX + event.clientX - dragStart.current.x, y: dragStart.current.offsetY + event.clientY - dragStart.current.y });
  };
  const endPan = () => { dragStart.current = null; setDragging(false); };
  const onWheel = (event: WheelEvent<HTMLDivElement>) => { event.preventDefault(); updateZoom(event.deltaY < 0 ? 0.1 : -0.1); };

  const polygons = useMemo(() => regions.filter((region) => region.points && region.points.length >= 3), [regions]);
  const markerRegions = useMemo(() => {
    const largestByRealm = new Map<string, { region: MapRegionLink; area: number }>();
    polygons.forEach((region) => {
      if (!region.points) return;
      const area = Math.abs(polygonArea(region.points));
      const previous = largestByRealm.get(region.entityId);
      if (!previous || area > previous.area) largestByRealm.set(region.entityId, { region, area });
    });
    return [...largestByRealm.values()].map(({ region }) => region);
  }, [polygons]);
  const hoveredRealmId = polygons.find((region) => region.id === hoveredRegionId)?.entityId ?? null;

  return <div className={`map-canvas ${spread ? 'map-canvas-spread' : 'map-canvas-page'} ${dragging ? 'is-panning' : ''}`} onPointerDown={startPan} onPointerMove={movePan} onPointerUp={endPan} onPointerCancel={endPan} onWheel={onWheel}>
    <div className="map-backdrop" aria-hidden="true" style={mapUrl ? { backgroundImage: `url("${mapUrl}")` } : undefined} />
    <div className="map-surface" ref={mapRef} style={{ transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px) scale(${zoom})` }}>
      {mapUrl ? <img className="map-art" src={mapUrl} alt="Mapa ilustrado de Eudorya" draggable={false} /> : <div className="map-loading">A abrir o mapa…</div>}
      <svg className={`map-region-layer ${drawRealmId ? 'is-drawing' : ''}`} viewBox="0 0 1000 1000" role="group" aria-label="Fronteiras dos reinos">
        {polygons.map((region, index) => {
          const owner = realms.find((realm) => realm.id === region.entityId);
          if (!owner || !region.points) return null;
          return <polygon key={region.id} points={pointString(region.points)} className={`map-region ${owner.id === selectedRealmId ? 'is-selected' : ''} ${owner.status === 'demonstration' ? 'is-demo' : ''}`} style={{ '--region-color': ['#b54834', '#3f6e4a', '#35608a', '#b38332', '#7e4e73'][index % 5] } as CSSProperties} role="button" tabIndex={0} aria-label={`Abrir ${owner.title}`} onMouseEnter={() => setHoveredRegionId(region.id)} onMouseLeave={() => setHoveredRegionId((current) => current === region.id ? null : current)} onFocus={() => setHoveredRegionId(region.id)} onBlur={() => setHoveredRegionId((current) => current === region.id ? null : current)} onClick={() => { if (!drawRealmId) onOpenRealm(owner.id); }} onKeyDown={(event) => { if ((event.key === 'Enter' || event.key === ' ') && !drawRealmId) { event.preventDefault(); onOpenRealm(owner.id); } }} />;
        })}
        {drawRealmId && <>
          {draftPoints.length > 1 && <polyline points={pointString(draftPoints)} className="map-region-draft-line" />}
          {draftPoints.length > 2 && <polygon points={pointString(draftPoints)} className="map-region-draft-fill" />}
          {draftPoints.map((point, index) => <circle key={`${point.x}-${point.y}-${index}`} cx={point.x} cy={point.y} r="5" className="map-region-point" />)}
          <rect className="map-drawing-capture" width="1000" height="1000" onClick={addPoint} />
        </>}
      </svg>
      {!drawRealmId && <div className="map-pin-layer" aria-label="Identificação dos reinos">
        {markerRegions.map((region, index) => {
          const owner = realms.find((realm) => realm.id === region.entityId);
          if (!owner || !region.points) return null;
          const anchor = getPolygonCentroid(region.points);
          const assetId = owner.flagAssetId;
          const isHovered = hoveredRealmId === owner.id;
          return <button type="button" key={`pin-${region.id}`} className={`map-region-pin ${isHovered ? 'is-hovered' : ''}`} style={{ left: `${anchor.x / 10}%`, top: `${anchor.y / 10}%`, '--region-color': ['#b54834', '#3f6e4a', '#35608a', '#b38332', '#7e4e73'][index % 5] } as CSSProperties} onMouseEnter={() => setHoveredRegionId(region.id)} onMouseLeave={() => setHoveredRegionId((current) => current === region.id ? null : current)} onFocus={() => setHoveredRegionId(region.id)} onBlur={() => setHoveredRegionId((current) => current === region.id ? null : current)} onClick={() => onOpenRealm(owner.id)} aria-label={`Abrir a página de ${owner.title}`}>
            {assetId && pinImages[assetId] && <span className="map-region-pin__flag"><img src={pinImages[assetId]} alt="" /></span>}
            <span className="map-region-pin__name">{owner.title}</span>
          </button>;
        })}
      </div>}
      {currentRegion?.points && !drawRealmId && <div className="map-selected-label">{realms.find((realm) => realm.id === selectedRealmId)?.title}</div>}
    </div>
    <div className="map-toolbar" aria-label="Ferramentas do mapa">
      {drawRealmId ? <>
        <label className="map-draw-choice">A desenhar
          <select value={drawRealmId} onChange={(event) => { setDrawRealmId(event.target.value); setDraftPoints([]); }} aria-label="Reino da fronteira">
            {realms.map((realm) => <option value={realm.id} key={realm.id}>{realm.title}</option>)}
          </select>
        </label>
        <span className="map-draw-count">{draftPoints.length} pontos</span>
        <button type="button" onClick={() => setDraftPoints((points) => points.slice(0, -1))} disabled={!draftPoints.length}>Desfazer ponto</button>
        <button type="button" className="map-tool-primary" onClick={() => void saveBoundary()} disabled={draftPoints.length < 3}>Concluir fronteira</button>
        <button type="button" onClick={cancelDrawing}>Cancelar</button>
      </> : <>
        <span className="map-hint">Arrasta para mover · roda do rato para zoom</span>
        {allowEdit && realms.length > 0 && <button type="button" className="map-tool-primary" onClick={beginDrawing}>Desenhar fronteira</button>}
        {allowEdit && selectedRealmId && currentRegion && <button type="button" onClick={() => void onDeleteRegion(currentRegion.id)}>Apagar fronteira</button>}
        <button type="button" onClick={() => updateZoom(-0.2)} disabled={zoom <= 1} aria-label="Diminuir zoom">−</button>
        <span className="map-zoom-label">{Math.round(zoom * 100)}%</span>
        <button type="button" onClick={() => updateZoom(0.2)} disabled={zoom >= 4} aria-label="Aumentar zoom">+</button>
        <button type="button" onClick={resetView}>Repor</button>
      </>}
    </div>
    {!drawRealmId && polygons.length === 0 && <div className="map-empty-note"><span>ATLAS DE EUDORYA</span><strong>A carta está pronta.</strong><p>Escolhe um reino e marca a sua fronteira no mapa.</p></div>}
    {drawRealmId && <div className="map-drawing-note">Clica no mapa para marcar cada ponto da fronteira. Usa pelo menos três pontos.</div>}
  </div>;
}

function getPolygonCentroid(points: Point[]) {
  let twiceArea = 0;
  let x = 0;
  let y = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    const cross = current.x * next.y - next.x * current.y;
    twiceArea += cross;
    x += (current.x + next.x) * cross;
    y += (current.y + next.y) * cross;
  }
  if (Math.abs(twiceArea) < 1e-8) return points.reduce((center, point) => ({ x: center.x + point.x / points.length, y: center.y + point.y / points.length }), { x: 0, y: 0 });
  return { x: x / (3 * twiceArea), y: y / (3 * twiceArea) };
}

function polygonArea(points: Point[]) {
  return points.reduce((area, point, index) => {
    const next = points[(index + 1) % points.length];
    return area + point.x * next.y - next.x * point.y;
  }, 0) / 2;
}

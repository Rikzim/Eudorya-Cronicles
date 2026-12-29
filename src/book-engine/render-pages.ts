import { EUDORYA_MAP_ASSET_ID, type Chapter, type ChronicleData, type Realm } from '../model';

const PAGE_WIDTH = 764;
const PAGE_HEIGHT = 1080;
const SPREAD_WIDTH = PAGE_WIDTH * 2;
const SPREAD_HEIGHT = PAGE_HEIGHT;
const COVER_INK = '#1b1a24';
const PALETTE = ['#b54834', '#3f6e4a', '#35608a', '#b38332', '#7e4e73'];
const coverAtlasUrl = new URL('../assets/models/eudorya-cover-atlas.jpg', import.meta.url).href;

export type BookDeck = {
  pages: string[];
  activeAreas: PageActiveArea[];
  spreadByRealmId: Map<string, number>;
  spreadByChapterId: Map<string, number>;
  atlasMapSpread: number;
  indexSpread: number;
};

function makeCanvas(width = PAGE_WIDTH, height = PAGE_HEIGHT) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Não foi possível compor as páginas do livro.');
  return { canvas, context };
}

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Não foi possível abrir uma ilustração local.'));
    image.src = source;
  });
}

function loadBlob(blob: Blob): Promise<HTMLImageElement> {
  const source = URL.createObjectURL(blob);
  return loadImage(source).finally(() => URL.revokeObjectURL(source));
}

function parchment(context: CanvasRenderingContext2D, width = PAGE_WIDTH, height = PAGE_HEIGHT) {
  const fill = context.createLinearGradient(0, 0, width, height);
  fill.addColorStop(0, '#d4c19a');
  fill.addColorStop(.14, '#e9d8b3');
  fill.addColorStop(.48, '#f3e7cb');
  fill.addColorStop(.79, '#e8d8b4');
  fill.addColorStop(1, '#cdb78a');
  context.fillStyle = fill;
  context.fillRect(0, 0, width, height);

  context.save();
  context.globalAlpha = .048;
  context.strokeStyle = '#725630';
  context.lineWidth = 1;
  for (let y = 11; y < height; y += 23) {
    context.beginPath();
    context.moveTo(0, y + Math.sin(y * .17) * 2.4);
    context.bezierCurveTo(width * .28, y - 3, width * .71, y + 2.5, width, y - 1);
    context.stroke();
  }
  context.globalAlpha = .035;
  context.fillStyle = '#574122';
  for (let index = 0; index < 620; index += 1) {
    const x = (index * 97 + Math.sin(index * 3.1) * 41 + width) % width;
    const y = (index * 53 + Math.cos(index * 2.7) * 29 + height) % height;
    const radius = index % 7 === 0 ? 1.15 : .55;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
}

function pageFrame(context: CanvasRenderingContext2D, folio: string, runningHead: string) {
  context.strokeStyle = 'rgba(107, 78, 42, .65)';
  context.lineWidth = 2;
  context.strokeRect(37, 39, PAGE_WIDTH - 74, PAGE_HEIGHT - 78);
  context.strokeStyle = 'rgba(137, 107, 60, .28)';
  context.lineWidth = 1;
  context.strokeRect(48, 50, PAGE_WIDTH - 96, PAGE_HEIGHT - 100);
  context.save();
  context.fillStyle = 'rgba(126, 91, 44, .7)';
  context.font = '20px Georgia, serif';
  context.textAlign = 'left';
  context.fillText('❧', 51, 121);
  context.save(); context.translate(PAGE_WIDTH - 51, 0); context.scale(-1, 1); context.fillText('❧', 0, 121); context.restore();
  context.save(); context.translate(0, PAGE_HEIGHT); context.scale(1, -1); context.fillText('❧', 51, 121); context.restore();
  context.save(); context.translate(PAGE_WIDTH, PAGE_HEIGHT); context.scale(-1, -1); context.fillText('❧', 51, 121); context.restore();
  context.restore();
  context.fillStyle = '#796342';
  context.font = '15px Georgia, serif';
  context.textAlign = 'left';
  context.fillText('CHRONICA EUDORYAE', 65, 76);
  context.textAlign = 'right';
  context.fillText(runningHead.toLocaleUpperCase('pt-PT'), PAGE_WIDTH - 65, 76);
  context.strokeStyle = 'rgba(107, 78, 42, .33)';
  context.beginPath();
  context.moveTo(65, 91);
  context.lineTo(PAGE_WIDTH - 65, 91);
  context.stroke();
  context.textAlign = 'center';
  context.fillStyle = '#8d7141';
  context.font = '16px Georgia, serif';
  context.fillText(`✦   ${folio}   ✦`, PAGE_WIDTH / 2, PAGE_HEIGHT - 55);
  context.textAlign = 'left';
}

function title(context: CanvasRenderingContext2D, kicker: string, heading: string, y = 153, maxWidth = PAGE_WIDTH - 112) {
  context.textAlign = 'center';
  context.fillStyle = '#8b7044';
  context.font = '15px Georgia, serif';
  context.fillText(kicker.toLocaleUpperCase('pt-PT'), PAGE_WIDTH / 2, y);
  context.fillStyle = '#31281d';
  context.font = '44px Georgia, serif';
  const lines = wrapWords(context, heading, maxWidth);
  lines.slice(0, 2).forEach((line, index) => context.fillText(line, PAGE_WIDTH / 2, y + 56 + index * 49));
  context.textAlign = 'left';
}

function wrapWords(context: CanvasRenderingContext2D, value: string, maxWidth: number) {
  const words = value.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && context.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else line = candidate;
  }
  if (line) lines.push(line);
  return lines;
}

function drawParagraphs(context: CanvasRenderingContext2D, paragraphs: string[], x: number, y: number, width: number, lineHeight = 29, maxLines = 25) {
  let cursor = y;
  let linesUsed = 0;
  for (const paragraph of paragraphs) {
    const wrapped = wrapWords(context, paragraph, width);
    for (const line of wrapped) {
      if (linesUsed >= maxLines) return cursor;
      context.fillText(line, x, cursor);
      cursor += lineHeight;
      linesUsed += 1;
    }
    cursor += Math.round(lineHeight * .42);
  }
  return cursor;
}

function documentText(value: unknown): string[] {
  if (!value || typeof value !== 'object') return [];
  const node = value as { type?: string; text?: string; attrs?: Record<string, unknown>; content?: unknown[] };
  if (node.type === 'text') return [node.text ?? ''];
  if (node.type === 'chronicleReference') return [String(node.attrs?.label ?? '')];
  if (node.type === 'hardBreak') return ['\n'];
  const childTexts = (node.content ?? []).flatMap(documentText);
  if (['paragraph', 'heading', 'blockquote', 'listItem'].includes(node.type ?? '')) childTexts.push('\n');
  return childTexts;
}

function chapterParagraphs(chapter: Chapter): string[] {
  const plain = documentText(chapter.body).join('').replace(/\n{2,}/g, '\n').trim();
  return plain.split('\n').map((paragraph) => paragraph.trim()).filter(Boolean);
}

function drawCover(texture: HTMLImageElement) {
  const { canvas, context } = makeCanvas();
  context.fillStyle = COVER_INK;
  context.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
  // The GLB atlas packs the front cover beside unrelated UV islands. This crop
  // keeps the leather panel and its tree engraving while leaving those islands out.
  const sourceX = Math.min(75, Math.round(texture.width * .037));
  const sourceWidth = Math.min(650, texture.width - sourceX);
  const sourceY = Math.round(texture.height * .537);
  const sourceHeight = Math.min(920, texture.height - sourceY);
  context.drawImage(texture, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, PAGE_WIDTH, PAGE_HEIGHT);
  context.save();
  context.fillStyle = 'rgba(17, 16, 23, .42)';
  context.fillRect(60, 130, PAGE_WIDTH - 120, 115);
  context.textAlign = 'center';
  context.fillStyle = '#e1c47f';
  context.shadowColor = '#1a1010';
  context.shadowBlur = 12;
  context.font = 'small-caps 28px Georgia, serif';
  context.fillText('THE WORLD CHRONICLE', PAGE_WIDTH / 2, 185);
  context.font = 'small-caps 57px Georgia, serif';
  context.fillText('EUDORYA', PAGE_WIDTH / 2, 234);
  context.restore();
  return canvas;
}

function drawInsideCover() {
  const { canvas, context } = makeCanvas();
  parchment(context);
  pageFrame(context, 'I', 'Ex libris');
  context.textAlign = 'center';
  context.fillStyle = '#725b39';
  context.font = 'italic 25px Georgia, serif';
  context.fillText('Um mundo preservado em palavras,', PAGE_WIDTH / 2, 420);
  context.fillText('mapas e memórias.', PAGE_WIDTH / 2, 458);
  context.fillStyle = '#947844';
  context.font = '80px Georgia, serif';
  context.fillText('✧', PAGE_WIDTH / 2, 590);
  context.font = '15px Georgia, serif';
  context.fillText('ARQUIVO PESSOAL · EDIÇÃO LOCAL', PAGE_WIDTH / 2, 652);
  return canvas;
}

function drawIndexPage(realms: Realm[], offset: number, folio: string) {
  const { canvas, context } = makeCanvas();
  parchment(context);
  pageFrame(context, folio, 'Index');
  title(context, 'Tabula regnorum', offset ? 'Continuação do índice' : 'Atlas de Eudorya', 145);
  const subset = realms.slice(offset, offset + 5);
  context.fillStyle = '#3d3021';
  context.font = '24px Georgia, serif';
  subset.forEach((realm, index) => {
    const row = index;
    const x = 70;
    const y = 320 + row * 104;
    context.fillStyle = realm.status === 'demonstration' ? '#96554b' : '#927345';
    context.font = '15px Georgia, serif';
    context.fillText(String(offset + index + 1).padStart(2, '0'), x, y);
    context.fillStyle = '#33291d';
    context.font = '23px Georgia, serif';
    context.fillText(realm.title.slice(0, 42), x + 36, y);
    context.fillStyle = '#857253';
    context.font = '15px Georgia, serif';
    context.fillText(realm.capital || (realm.status === 'demonstration' ? 'REGISTO DE DEMONSTRAÇÃO' : 'SEM CAPITAL REGISTADA'), x + 36, y + 29);
    context.strokeStyle = 'rgba(111, 84, 48, .24)';
    context.beginPath();
    context.moveTo(x + 36, y + 47);
    context.lineTo(PAGE_WIDTH - 70, y + 47);
    context.stroke();
  });
  if (!subset.length) {
    context.textAlign = 'center';
    context.fillStyle = '#837254';
    context.font = '20px Georgia, serif';
    context.fillText('Ainda não há reinos registados.', PAGE_WIDTH / 2, 430);
    context.textAlign = 'left';
  }
  return canvas;
}

function drawMapSpread(map: HTMLImageElement | null, data: ChronicleData, realms: Realm[], assetImages: Map<string, HTMLImageElement>, activeAreas: PageActiveArea[]) {
  const { canvas, context } = makeCanvas(SPREAD_WIDTH, SPREAD_HEIGHT);
  parchment(context, SPREAD_WIDTH, SPREAD_HEIGHT);
  const imageWidth = map?.naturalWidth ?? 1;
  const imageHeight = map?.naturalHeight ?? 1;
  const scale = map ? Math.max(SPREAD_WIDTH / imageWidth, SPREAD_HEIGHT / imageHeight) : 1;
  const drawWidth = map ? imageWidth * scale : SPREAD_WIDTH;
  const drawHeight = map ? imageHeight * scale : SPREAD_HEIGHT;
  const drawX = (SPREAD_WIDTH - drawWidth) / 2;
  const drawY = (SPREAD_HEIGHT - drawHeight) / 2;
  if (map) {
    context.drawImage(map, drawX, drawY, drawWidth, drawHeight);
    context.fillStyle = 'rgba(24, 28, 24, .12)';
    context.fillRect(0, 0, SPREAD_WIDTH, SPREAD_HEIGHT);
  } else {
    context.fillStyle = '#d6c39e';
    context.fillRect(0, 0, SPREAD_WIDTH, SPREAD_HEIGHT);
    context.textAlign = 'center';
    context.fillStyle = '#665438';
    context.font = '26px Georgia, serif';
    context.fillText('O mapa original ainda não foi carregado.', SPREAD_WIDTH / 2, SPREAD_HEIGHT / 2);
  }
  drawAtlasEmbellishments(context);

  const regions = data.mapRegions.filter((region) => region.points && region.points.length >= 3);
  const markerRegions = new Map<string, { owner: Realm; points: Array<{ x: number; y: number }>; index: number; area: number }>;
  regions.forEach((region, index) => {
    const owner = realms.find((realm) => realm.id === region.entityId);
    if (!owner || !region.points) return;
    const points = region.points.map((point) => ({ x: drawX + (point.x / 1000) * drawWidth, y: drawY + (point.y / 1000) * drawHeight }));
    const area = Math.abs(polygonSignedArea(points));
    const existingMarker = markerRegions.get(owner.id);
    if (!existingMarker || area > existingMarker.area) markerRegions.set(owner.id, { owner, points, index, area });
    const regionColor = PALETTE[index % PALETTE.length];
    context.save();
    context.beginPath();
    points.forEach((point, pointIndex) => pointIndex ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y));
    context.closePath();
    // Balanced translucent wash so terrain details remain crisp beneath the territory.
    context.fillStyle = `${regionColor}2e`;
    context.fill();
    // Hand-painted inner border tint clipped strictly inside the polygon.
    context.save();
    context.clip();
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.strokeStyle = `${regionColor}30`;
    context.lineWidth = 18;
    context.stroke();
    context.restore();
    // Triple cartographic border: dark ink rim + parchment halo + heraldic color stroke.
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.setLineDash(owner.status === 'demonstration' ? [14, 9] : []);
    context.strokeStyle = 'rgba(24, 17, 11, .90)';
    context.lineWidth = 7.4;
    context.stroke();
    context.strokeStyle = 'rgba(246, 232, 194, .68)';
    context.lineWidth = 4.5;
    context.stroke();
    context.strokeStyle = regionColor;
    context.lineWidth = 2.6;
    context.stroke();
    context.setLineDash([]);
    context.restore();

    for (let side = 0; side < 2; side += 1) {
      const left = side * PAGE_WIDTH;
      const clipped = clipPolygon(points, left, 0, left + PAGE_WIDTH, PAGE_HEIGHT);
      if (clipped.length < 3) continue;
      const local = clipped.map((point) => ({ x: (point.x - left) / PAGE_WIDTH, y: point.y / PAGE_HEIGHT }));
      const minX = Math.min(...local.map((point) => point.x));
      const maxX = Math.max(...local.map((point) => point.x));
      const minY = Math.min(...local.map((point) => point.y));
      const maxY = Math.max(...local.map((point) => point.y));
      const anchor = polygonCentroid(local);
      activeAreas.push({ faceIndex: side ? 4 : 3, entityId: owner.id, left: minX, top: minY, width: maxX - minX, height: maxY - minY, polygon: local, anchor, title: owner.title });
    }
  });

  markerRegions.forEach(({ owner, points }) => {
    if (!owner.flagAssetId) return;
    const image = assetImages.get(owner.flagAssetId);
    if (!image) return;
    const anchor = polygonCentroid(points);
    drawRealmBannerMarker(context, anchor.x, anchor.y, image, owner.title);
  });

  const seam = context.createLinearGradient(PAGE_WIDTH - 34, 0, PAGE_WIDTH + 34, 0);
  seam.addColorStop(0, 'rgba(35, 29, 21, .22)');
  seam.addColorStop(.5, 'rgba(22, 18, 14, .45)');
  seam.addColorStop(1, 'rgba(35, 29, 21, .22)');
  context.fillStyle = seam;
  context.fillRect(PAGE_WIDTH - 35, 0, 70, PAGE_HEIGHT);
  return [splitSpread(canvas, 0), splitSpread(canvas, 1)];
}

function drawAtlasEmbellishments(context: CanvasRenderingContext2D) {
  context.save();
  context.strokeStyle = 'rgba(237, 211, 157, .46)';
  context.lineWidth = 1.2;
  context.strokeRect(22, 22, SPREAD_WIDTH - 44, PAGE_HEIGHT - 44);
  context.strokeStyle = 'rgba(31, 35, 29, .45)';
  context.lineWidth = 1;
  context.strokeRect(28, 28, SPREAD_WIDTH - 56, PAGE_HEIGHT - 56);
  context.globalAlpha = .45;
  context.strokeStyle = '#e6d3a6';
  for (let x = 56; x < SPREAD_WIDTH - 48; x += 38) {
    context.beginPath(); context.moveTo(x, 22); context.lineTo(x, x % 4 === 0 ? 31 : 27); context.stroke();
    context.beginPath(); context.moveTo(x, PAGE_HEIGHT - 22); context.lineTo(x, PAGE_HEIGHT - (x % 4 === 0 ? 31 : 27)); context.stroke();
  }
  for (let y = 56; y < PAGE_HEIGHT - 48; y += 38) {
    context.beginPath(); context.moveTo(22, y); context.lineTo(y % 4 === 0 ? 31 : 27, y); context.stroke();
    context.beginPath(); context.moveTo(SPREAD_WIDTH - 22, y); context.lineTo(SPREAD_WIDTH - (y % 4 === 0 ? 31 : 27), y); context.stroke();
  }
  context.save();
  context.translate(72, 82);
  context.strokeStyle = 'rgba(25, 30, 25, .75)';
  context.fillStyle = 'rgba(242, 222, 179, .9)';
  context.lineWidth = 1.5;
  context.beginPath(); context.arc(0, 0, 29, 0, Math.PI * 2); context.stroke();
  context.beginPath(); context.arc(0, 0, 23, 0, Math.PI * 2); context.stroke();
  for (let index = 0; index < 8; index += 1) {
    const angle = (Math.PI * index) / 4 - Math.PI / 2;
    const outer = index % 2 === 0 ? 22 : 14;
    context.beginPath();
    context.moveTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
    context.lineTo(Math.cos(angle + Math.PI / 8) * 4, Math.sin(angle + Math.PI / 8) * 4);
    context.lineTo(Math.cos(angle - Math.PI / 8) * 4, Math.sin(angle - Math.PI / 8) * 4);
    context.closePath();
    context.fill(); context.stroke();
  }
  context.fillStyle = '#252b24';
  context.font = 'bold 9px Georgia, serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText('N', 0, -39);
  context.restore();
  context.restore();
}

function clipPolygon(points: Array<{ x: number; y: number }>, left: number, top: number, right: number, bottom: number) {
  let output = points;
  const edges = [
    { inside: (p: { x: number; y: number }) => p.x >= left, intersect: (a: { x: number; y: number }, b: { x: number; y: number }) => ({ x: left, y: a.y + (b.y - a.y) * ((left - a.x) / (b.x - a.x)) }) },
    { inside: (p: { x: number; y: number }) => p.x <= right, intersect: (a: { x: number; y: number }, b: { x: number; y: number }) => ({ x: right, y: a.y + (b.y - a.y) * ((right - a.x) / (b.x - a.x)) }) },
    { inside: (p: { x: number; y: number }) => p.y >= top, intersect: (a: { x: number; y: number }, b: { x: number; y: number }) => ({ y: top, x: a.x + (b.x - a.x) * ((top - a.y) / (b.y - a.y)) }) },
    { inside: (p: { x: number; y: number }) => p.y <= bottom, intersect: (a: { x: number; y: number }, b: { x: number; y: number }) => ({ y: bottom, x: a.x + (b.x - a.x) * ((bottom - a.y) / (b.y - a.y)) }) },
  ];
  for (const edge of edges) {
    const input = output;
    output = [];
    if (!input.length) break;
    let previous = input[input.length - 1];
    for (const current of input) {
      const currentInside = edge.inside(current);
      const previousInside = edge.inside(previous);
      if (currentInside) {
        if (!previousInside) output.push(edge.intersect(previous, current));
        output.push(current);
      } else if (previousInside) output.push(edge.intersect(previous, current));
      previous = current;
    }
  }
  return output;
}

function polygonCentroid(points: Array<{ x: number; y: number }>) {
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

function polygonSignedArea(points: Array<{ x: number; y: number }>) {
  return points.reduce((area, point, index) => {
    const next = points[(index + 1) % points.length];
    return area + point.x * next.y - next.x * point.y;
  }, 0) / 2;
}

function drawRealmBannerMarker(context: CanvasRenderingContext2D, x: number, y: number, image: HTMLImageElement, title: string) {
  context.save();
  context.translate(x, y);
  const ratio = Math.min(128 / image.naturalWidth, 88 / image.naturalHeight);
  const width = Math.max(1, image.naturalWidth * ratio);
  const height = Math.max(1, image.naturalHeight * ratio);
  context.shadowColor = 'rgba(18, 12, 6, .78)';
  context.shadowBlur = 11;
  context.shadowOffsetY = 5;
  context.drawImage(image, -width / 2, -height / 2, width, height);

  // Medieval-style realm label drawn directly below the banner.
  const label = title.trim().toLocaleUpperCase('pt-PT');
  if (label) {
    context.shadowColor = 'rgba(15, 10, 5, .85)';
    context.shadowBlur = 6;
    context.shadowOffsetY = 2;
    context.textAlign = 'center';
    context.textBaseline = 'top';
    context.font = '700 22px "Palatino Linotype", "Book Antiqua", "Cinzel", Georgia, serif';
    context.lineJoin = 'round';
    context.lineWidth = 6;
    context.strokeStyle = 'rgba(20, 13, 7, .92)';
    context.strokeText(label, 0, height / 2 + 10);
    context.fillStyle = '#f5e6c0';
    context.fillText(label, 0, height / 2 + 10);
  }
  context.restore();
}

function splitSpread(spread: HTMLCanvasElement, side: 0 | 1) {
  const { canvas, context } = makeCanvas();
  context.drawImage(spread, side * PAGE_WIDTH, 0, PAGE_WIDTH, PAGE_HEIGHT, 0, 0, PAGE_WIDTH, PAGE_HEIGHT);
  return canvas;
}

function drawRealmBannerPage(realm: Realm, image?: HTMLImageElement) {
  const { canvas, context } = makeCanvas();
  parchment(context);
  pageFrame(context, '—', 'Insignia');
  context.textAlign = 'center';
  context.fillStyle = '#8d7141';
  context.font = 'small-caps 16px Georgia, serif';
  context.fillText('VEXILLUM REGNI', PAGE_WIDTH / 2, 115);
  context.fillStyle = '#43321f';
  context.font = 'small-caps 33px Georgia, serif';
  context.fillText(realm.title.slice(0, 34), PAGE_WIDTH / 2, 164, PAGE_WIDTH - 130);
  context.strokeStyle = 'rgba(128, 97, 52, .45)';
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(160, 190);
  context.lineTo(PAGE_WIDTH - 160, 190);
  context.stroke();
  context.fillStyle = '#9b7c48';
  context.font = '23px Georgia, serif';
  context.fillText('✧', PAGE_WIDTH / 2, 202);

  context.fillStyle = 'rgba(150, 117, 66, .16)';
  context.fillRect(100, 242, PAGE_WIDTH - 200, 620);
  context.strokeStyle = '#997542';
  context.lineWidth = 2;
  context.strokeRect(100, 242, PAGE_WIDTH - 200, 620);
  context.strokeStyle = 'rgba(137, 103, 55, .55)';
  context.lineWidth = 1;
  context.strokeRect(112, 254, PAGE_WIDTH - 224, 596);
  for (const [x, y, sx, sy] of [[115, 257, 1, 1], [PAGE_WIDTH - 115, 257, -1, 1], [115, 847, 1, -1], [PAGE_WIDTH - 115, 847, -1, -1]]) {
    context.save();
    context.translate(x, y);
    context.scale(sx, sy);
    context.fillStyle = '#977746';
    context.font = '22px Georgia, serif';
    context.fillText('❧', 0, 0);
    context.restore();
  }
  if (image) {
    const maxWidth = PAGE_WIDTH - 260;
    const maxHeight = 510;
    const ratio = Math.min(maxWidth / image.naturalWidth, maxHeight / image.naturalHeight);
    const width = image.naturalWidth * ratio;
    const height = image.naturalHeight * ratio;
    context.drawImage(image, (PAGE_WIDTH - width) / 2, 278 + (510 - height) / 2, width, height);
  } else {
    context.fillStyle = '#c8ad74';
    context.beginPath();
    context.moveTo(PAGE_WIDTH / 2, 320);
    context.lineTo(PAGE_WIDTH / 2 + 170, 376);
    context.lineTo(PAGE_WIDTH / 2 + 150, 710);
    context.lineTo(PAGE_WIDTH / 2, 790);
    context.lineTo(PAGE_WIDTH / 2 - 150, 710);
    context.lineTo(PAGE_WIDTH / 2 - 170, 376);
    context.closePath();
    context.fill();
    context.strokeStyle = '#765c34';
    context.lineWidth = 3;
    context.stroke();
    context.fillStyle = '#725432';
    context.font = 'bold 142px Georgia, serif';
    context.fillText(realm.title.slice(0, 1).toLocaleUpperCase('pt-PT'), PAGE_WIDTH / 2, 570);
  }
  context.fillStyle = '#765d3a';
  context.font = 'italic 19px Georgia, serif';
  context.fillText(realm.motto ? `“${realm.motto}”` : 'ESTANDARTE OFICIAL', PAGE_WIDTH / 2, 905, PAGE_WIDTH - 130);
  context.textAlign = 'center';
  return canvas;
}

function drawRealmIdentity(realm: Realm) {
  const { canvas, context } = makeCanvas();
  parchment(context);
  pageFrame(context, '—', 'Regnum');
  title(context, realm.status === 'demonstration' ? 'Registo demonstrativo' : 'Registo de reino', realm.title, 130);
  if (realm.status === 'demonstration') {
    context.textAlign = 'center';
    context.fillStyle = '#884a42';
    context.font = '14px Georgia, serif';
    context.fillText('DEMONSTRAÇÃO · SEM CANONE OFICIAL', PAGE_WIDTH / 2, 235);
    context.textAlign = 'left';
  }
  context.textAlign = 'center';
  context.fillStyle = '#765d3a';
  context.font = 'italic 19px Georgia, serif';
  context.fillText(realm.motto ? `“${realm.motto}”` : 'LEMA NÃO REGISTADO', PAGE_WIDTH / 2, realm.status === 'demonstration' ? 281 : 257, PAGE_WIDTH - 120);
  context.textAlign = 'left';
  const facts = [
    ['Capital', realm.capital], ['Monarca', realm.monarch], ['Dinastia', realm.dynasty],
    ['Governo', realm.government], ['População', realm.population], ['Religião', realm.religion],
    ['Língua', realm.language], ['Símbolos', realm.symbols],
  ].filter(([, value]) => value);
  context.textAlign = 'center';
  context.fillStyle = '#8d7141';
  context.font = 'small-caps 14px Georgia, serif';
  context.fillText('DADOS E IDENTIDADE', PAGE_WIDTH / 2, 330);
  context.textAlign = 'left';
  context.strokeStyle = 'rgba(128, 97, 52, .48)';
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(75, 348);
  context.lineTo(PAGE_WIDTH - 75, 348);
  context.stroke();

  if (!facts.length) {
    context.textAlign = 'center';
    context.fillStyle = '#88785c';
    context.font = 'italic 17px Georgia, serif';
    context.fillText('Os dados deste reino ainda aguardam registo.', PAGE_WIDTH / 2, 488);
    context.textAlign = 'left';
  }
  facts.forEach(([label, value], index) => {
    const column = index % 2;
    const row = Math.floor(index / 2);
    const x = 70 + column * 312;
    const y = 373 + row * 145;
    context.fillStyle = 'rgba(221, 204, 167, .22)';
    context.fillRect(x, y, 286, 130);
    context.strokeStyle = 'rgba(135, 101, 54, .38)';
    context.lineWidth = 1;
    context.strokeRect(x, y, 286, 130);
    context.fillStyle = '#927449';
    context.font = 'small-caps 12px Georgia, serif';
    context.fillText(String(label).toLocaleUpperCase('pt-PT'), x + 13, y + 23);
    context.strokeStyle = 'rgba(128, 97, 52, .28)';
    context.beginPath();
    context.moveTo(x + 13, y + 34);
    context.lineTo(x + 273, y + 34);
    context.stroke();
    let fontSize = 19;
    let lines: string[] = [];
    do {
      context.font = `${fontSize}px Georgia, serif`;
      lines = wrapWords(context, String(value), 258);
      if (lines.length <= 4 || fontSize <= 13) break;
      fontSize -= 1;
    } while (fontSize >= 13);
    context.fillStyle = '#3c3022';
    context.font = `${fontSize}px Georgia, serif`;
    lines.forEach((line, lineIndex) => context.fillText(line, x + 13, y + 57 + lineIndex * (fontSize + 4), 258));
  });
  if (realm.chapters.length) {
    context.textAlign = 'center';
    context.fillStyle = '#8c7041';
    context.font = '13px Georgia, serif';
    context.fillText(`${realm.chapters.length} ${realm.chapters.length === 1 ? 'CAPÍTULO' : 'CAPÍTULOS'} NA CRÓNICA`, PAGE_WIDTH / 2, 978);
  }
  return canvas;
}

function pageSurface(context: CanvasRenderingContext2D, background?: HTMLImageElement) {
  if (!background) {
    parchment(context);
    return;
  }
  context.drawImage(background, 0, 0, PAGE_WIDTH, PAGE_HEIGHT);
  context.fillStyle = 'rgba(245, 236, 215, .82)';
  context.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
}

function drawIllustration(context: CanvasRenderingContext2D, image: HTMLImageElement, caption: string, top: number, maxHeight = 250) {
  const left = 82;
  const width = PAGE_WIDTH - 164;
  const imageTop = top + 18;
  const imageBottom = top + maxHeight - 36;
  const ratio = Math.min(width / image.naturalWidth, (imageBottom - imageTop) / image.naturalHeight);
  const imageWidth = image.naturalWidth * ratio;
  const imageHeight = image.naturalHeight * ratio;
  context.fillStyle = 'rgba(125, 96, 52, .08)';
  context.fillRect(left, top, width, maxHeight);
  context.strokeStyle = 'rgba(130, 99, 55, .55)';
  context.lineWidth = 1;
  context.strokeRect(left, top, width, maxHeight);
  context.drawImage(image, (PAGE_WIDTH - imageWidth) / 2, imageTop + (imageBottom - imageTop - imageHeight) / 2, imageWidth, imageHeight);
  context.textAlign = 'center';
  context.fillStyle = '#806640';
  context.font = '13px Georgia, serif';
  context.fillText(caption.slice(0, 72) || 'ILUSTRAÇÃO', PAGE_WIDTH / 2, top + maxHeight - 12);
  context.textAlign = 'left';
}

function drawIllustrationPage(chapter: Chapter, chapterIndex: number, image: HTMLImageElement | undefined, imageIndex: number, side: 0 | 1, background?: HTMLImageElement) {
  const { canvas, context } = makeCanvas();
  pageSurface(context, background);
  pageFrame(context, `${String(chapterIndex + 1).padStart(2, '0')} · ${imageIndex + 1}`, 'Imago');
  title(context, 'Ilustração da crónica', chapter.title || 'Capítulo sem título', 145);
  if (image) drawIllustration(context, image, `${chapter.title} · ilustração ${imageIndex + 1}`, 295, 650);
  else {
    context.textAlign = 'center';
    context.fillStyle = '#8d7141';
    context.font = 'italic 20px Georgia, serif';
    context.fillText('Continua na página seguinte.', PAGE_WIDTH / 2, 530);
    context.textAlign = 'left';
  }
  if (side === 1) {
    context.textAlign = 'center';
    context.fillStyle = '#8d7141';
    context.font = 'italic 20px Georgia, serif';
    context.fillText('Fim das ilustrações deste capítulo.', PAGE_WIDTH / 2, 970);
    context.textAlign = 'left';
  }
  return canvas;
}

function drawChapterSide(chapter: Chapter, chapterIndex: number, paragraphs: string[], side: 0 | 1, illustration?: HTMLImageElement, background?: HTMLImageElement) {
  const { canvas, context } = makeCanvas();
  pageSurface(context, background);
  pageFrame(context, `${String(chapterIndex + 1).padStart(2, '0')}`, 'Chronica');
  if (side === 0) {
    title(context, 'Crónica do reino', chapter.title || 'Capítulo sem título', 146);
    if (chapter.subtitle) {
      context.textAlign = 'center';
      context.fillStyle = '#826b49';
      context.font = 'italic 18px Georgia, serif';
      context.fillText(chapter.subtitle.slice(0, 70), PAGE_WIDTH / 2, 270);
      context.textAlign = 'left';
    }
    context.fillStyle = '#433729';
    context.font = '20px Georgia, serif';
    drawParagraphs(context, paragraphs.slice(0, Math.ceil(paragraphs.length / 2)), 82, 344, PAGE_WIDTH - 164, 29, illustration ? (chapter.pageLayout === 'illustrated' ? 10 : 12) : 22);
    if (illustration) drawIllustration(context, illustration, `${chapter.title} · ilustração 1`, chapter.pageLayout === 'illustrated' ? 655 : 725, chapter.pageLayout === 'illustrated' ? 305 : 235);
  } else {
    title(context, 'Continuação', chapter.title || 'Capítulo sem título', 146);
    context.fillStyle = '#433729';
    context.font = '20px Georgia, serif';
    drawParagraphs(context, paragraphs.slice(Math.ceil(paragraphs.length / 2)), 82, 275, PAGE_WIDTH - 164, 29, illustration ? (chapter.pageLayout === 'illustrated' ? 9 : 11) : 28);
    const references = (chapter.body.content ?? []).flatMap((node) => collectReferences(node));
    if (references.length) {
      const y = illustration ? (chapter.pageLayout === 'illustrated' ? 925 : 947) : Math.min(970, 330 + Math.min(paragraphs.length, 20) * 27);
      context.fillStyle = '#8b7044';
      context.font = '13px Georgia, serif';
      context.fillText('REFERÊNCIAS', 82, y);
      references.slice(0, 5).forEach((reference, index) => context.fillText(`${index + 1}. ${reference.label}`, 82, y + 29 + index * 24));
    }
    if (illustration) drawIllustration(context, illustration, `${chapter.title} · ilustração 2`, chapter.pageLayout === 'illustrated' ? 545 : 625, chapter.pageLayout === 'illustrated' ? 320 : 260);
  }
  return canvas;
}

function collectReferences(node: unknown): Array<{ id: string; label: string }> {
  if (!node || typeof node !== 'object') return [];
  const item = node as { type?: string; attrs?: Record<string, unknown>; content?: unknown[] };
  const current = item.type === 'chronicleReference' && typeof item.attrs?.entityId === 'string'
    ? [{ id: item.attrs.entityId, label: String(item.attrs.label ?? 'Referência') }]
    : [];
  return current.concat((item.content ?? []).flatMap(collectReferences));
}

function makeDeskTexture() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="320"><defs><linearGradient id="wood" x2="0" y2="1"><stop stop-color="#17201b"/><stop offset=".48" stop-color="#101713"/><stop offset="1" stop-color="#080d0a"/></linearGradient><radialGradient id="lamp"><stop stop-color="#78562c" stop-opacity=".15"/><stop offset=".62" stop-color="#273027" stop-opacity=".05"/><stop offset="1" stop-color="#070a08" stop-opacity=".2"/></radialGradient><pattern id="grain" width="210" height="96" patternUnits="userSpaceOnUse"><path d="M-15 17 C34 7 72 26 122 15 S188 17 232 8M-30 47 C27 35 71 59 126 43 S188 51 228 38M-20 79 C34 65 70 88 122 72 S188 76 231 65" fill="none" stroke="#b79b63" stroke-opacity=".055" stroke-width="1"/><path d="M15 0 C20 32 7 65 16 96M168 0 C161 34 175 62 166 96" fill="none" stroke="#030705" stroke-opacity=".42" stroke-width="3"/></pattern><linearGradient id="edge"><stop stop-color="#0a0e0b"/><stop offset=".5" stop-color="#a18249" stop-opacity=".16"/><stop offset="1" stop-color="#0a0e0b"/></linearGradient></defs><rect width="640" height="320" fill="url(#wood)"/><rect width="640" height="320" fill="url(#grain)"/><rect width="640" height="320" fill="url(#lamp)"/><path d="M0 1H640M0 319H640" stroke="url(#edge)" stroke-width="2"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function makeEdgeTexture(color: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="512"><defs><linearGradient id="g"><stop stop-color="#3f2a19"/><stop offset=".26" stop-color="${color}"/><stop offset=".54" stop-color="#ead19a"/><stop offset=".78" stop-color="${color}"/><stop offset="1" stop-color="#3f2a19"/></linearGradient></defs><rect width="128" height="512" fill="url(#g)"/><path d="M8 0V512M120 0V512" stroke="#634621" stroke-opacity=".65" stroke-width="3"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export async function renderBookDeck(data: ChronicleData): Promise<BookDeck> {
  const realms = data.entities.filter((entity): entity is Realm => entity.kind === 'realm');
  const mapAsset = data.assets.find((asset) => asset.id === EUDORYA_MAP_ASSET_ID);
  const chapterImageIds = [...new Set(realms.flatMap((realm) => realm.chapters.flatMap((chapter) => [...chapter.imageAssetIds, ...(chapter.backgroundAssetId ? [chapter.backgroundAssetId] : [])])))];
  const realmSymbolAssetIds = realms.flatMap((realm) => [realm.flagAssetId, realm.crestAssetId]).filter((id): id is string => Boolean(id));
  const imageAssets = new Map(data.assets.filter((asset) => chapterImageIds.includes(asset.id) || realmSymbolAssetIds.includes(asset.id)).map((asset) => [asset.id, asset]));
  const [coverTexture, mapImage, imageEntries] = await Promise.all([
    loadImage(coverAtlasUrl),
    mapAsset ? loadBlob(mapAsset.blob).catch(() => null) : Promise.resolve(null),
    Promise.all([...imageAssets].map(async ([id, asset]) => [id, await loadBlob(asset.blob).catch(() => null)] as const)),
  ]);
  const imagesByAssetId = new Map(imageEntries.filter((entry): entry is readonly [string, HTMLImageElement] => entry[1] !== null));
  const activeAreas: PageActiveArea[] = [];
  const pages = [drawCover(coverTexture).toDataURL('image/jpeg', .92), drawInsideCover().toDataURL('image/jpeg', .88)];
  const spreadByRealmId = new Map<string, number>();
  const spreadByChapterId = new Map<string, number>();
  const indexSpread = 3;
  const atlasMapSpread = 2;

  const openingIndex = drawIndexPage(realms, 0, 'II');
  contextText(openingIndex, 'VIRA A PÁGINA PARA ABRIR O ATLAS', 945);
  pages.push(openingIndex.toDataURL('image/jpeg', .88));

  const mapPages = drawMapSpread(mapImage, data, realms, imagesByAssetId, activeAreas);
  pages.push(...mapPages.map((page) => page.toDataURL('image/jpeg', .9)));

  const indexSpreadCount = Math.max(1, Math.ceil(realms.length / 10));
  for (let spreadIndex = 0; spreadIndex < indexSpreadCount; spreadIndex += 1) {
    const firstOffset = spreadIndex * 10;
    const leftFace = pages.length;
    pages.push(drawIndexPage(realms, firstOffset, `III · ${spreadIndex * 2 + 1}`).toDataURL('image/jpeg', .88));
    pages.push(drawIndexPage(realms, firstOffset + 5, `III · ${spreadIndex * 2 + 2}`).toDataURL('image/jpeg', .88));
    realms.slice(firstOffset, firstOffset + 5).forEach((realm, index) => {
      activeAreas.push({ faceIndex: leftFace, entityId: realm.id, left: .08, top: .245 + index * .095, width: .84, height: .07, title: realm.title });
    });
    realms.slice(firstOffset + 5, firstOffset + 10).forEach((realm, index) => {
      activeAreas.push({ faceIndex: leftFace + 1, entityId: realm.id, left: .08, top: .245 + index * .095, width: .84, height: .07, title: realm.title });
    });
  }

  const spreadByIndex = new Map<string, number>();
  realms.forEach((realm, index) => {
    const spread = 3 + indexSpreadCount + index;
    spreadByRealmId.set(realm.id, spread);
    spreadByIndex.set(realm.id, index);
    const bannerAssetId = realm.flagAssetId ?? realm.crestAssetId;
    const bannerPage = drawRealmBannerPage(realm, bannerAssetId ? imagesByAssetId.get(bannerAssetId) : undefined);
    const identityPage = drawRealmIdentity(realm);
    const mapFace = pages.length;
    pages.push(bannerPage.toDataURL('image/jpeg', .9), identityPage.toDataURL('image/jpeg', .9));
    if (realm.chapters[0]) activeAreas.push({ faceIndex: mapFace + 1, entityId: realm.id, chapterId: realm.chapters[0].id, left: .08, top: .875, width: .84, height: .06, title: 'Abrir a crónica' });
  });

  let nextChapterSpread = Math.ceil(pages.length / 2);
  realms.forEach((realm) => {
    realm.chapters.forEach((chapter, chapterIndex) => {
      spreadByChapterId.set(chapter.id, nextChapterSpread);
      const paragraphs = chapterParagraphs(chapter);
      const illustrations = chapter.imageAssetIds.map((id) => imagesByAssetId.get(id)).filter((image): image is HTMLImageElement => Boolean(image));
      const background = chapter.backgroundAssetId ? imagesByAssetId.get(chapter.backgroundAssetId) : undefined;
      const left = drawChapterSide(chapter, chapterIndex, paragraphs, 0, illustrations[0], background);
      const right = drawChapterSide(chapter, chapterIndex, paragraphs, 1, illustrations[1], background);
      const firstFace = pages.length;
      pages.push(left.toDataURL('image/jpeg', .88), right.toDataURL('image/jpeg', .88));
      const references = (chapter.body.content ?? []).flatMap((node) => collectReferences(node));
      references.slice(0, 5).forEach((reference, index) => {
        activeAreas.push({ faceIndex: firstFace + 1, entityId: reference.id, chapterId: chapter.id, left: .1, top: .66 + index * .045, width: .8, height: .04, title: reference.label });
      });
      activeAreas.push({ faceIndex: firstFace + 1, entityId: realm.id, chapterId: chapter.id, left: .08, top: .90, width: .84, height: .045, title: 'Voltar à identidade do reino' });
      nextChapterSpread += 1;
      const remainingIllustrations = illustrations.slice(2);
      for (let offset = 0; offset < remainingIllustrations.length; offset += 2) {
        const pageA = drawIllustrationPage(chapter, chapterIndex, remainingIllustrations[offset], offset, 0, background);
        const pageB = drawIllustrationPage(chapter, chapterIndex, remainingIllustrations[offset + 1], offset + 1, 1, background);
        pages.push(pageA.toDataURL('image/jpeg', .88), pageB.toDataURL('image/jpeg', .88));
        nextChapterSpread += 1;
      }
    });
  });

  const appendix = drawIndexPage([], 0, '—');
  contextText(appendix, 'FIM DO ÍNDICE · CONTINUA A ESCREVER A HISTÓRIA', 945);
  pages.push(appendix.toDataURL('image/jpeg', .86));
  const rear = drawInsideCover();
  pages.push(rear.toDataURL('image/jpeg', .88));
  pages.push(drawCover(coverTexture).toDataURL('image/jpeg', .9));
  if (pages.length % 2) pages.splice(pages.length - 2, 0, drawInsideCover().toDataURL('image/jpeg', .86));

  return { pages, activeAreas, spreadByRealmId, spreadByChapterId, atlasMapSpread, indexSpread };
}

function contextText(canvas: HTMLCanvasElement, value: string, y: number) {
  const context = canvas.getContext('2d');
  if (!context) return;
  context.textAlign = 'center';
  context.fillStyle = '#937849';
  context.font = '13px Georgia, serif';
  context.fillText(value, PAGE_WIDTH / 2, y);
  context.textAlign = 'left';
}

export function bookTextures(deck: BookDeck) {
  const paperEdge = makeEdgeTexture('#bd9a5c');
  return {
    pages: deck.pages,
    spineInner: makeEdgeTexture('#c9aa71'),
    spineOuter: makeEdgeTexture('#5b3b20'),
    coverEdgeTB: paperEdge,
    coverEdgeLR: makeEdgeTexture('#5b3b20'),
    spineEdgeTB: paperEdge,
    spineEdgeLR: makeEdgeTexture('#4a321d'),
    desk: makeDeskTexture(),
  };
}

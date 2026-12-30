const API = '/api/v1';
const KIND = { RECOMMENDED: '추천 길', FASTEST: '빠른 길', ALTERNATIVE: '다른 길' };
const TYPE = { CCTV: 'CCTV', EMERGENCY_BELL: '방범벨', POLICE: '경찰서', FIRE: '소방서' };
const PLANNED = { SECURITY_LIGHT: '보안등' }; // 추후 추가 예정. 좌표가 있는 자료를 넣으면 TYPE으로 옮긴다
const NAME = { ...TYPE, ...PLANNED };
const ICON = {
  CCTV: '<path d="M2.6 8.3 14.9 3.6l2.5 6.6L5.1 14.9zM18 7.2l2.6-1 1.5 4-2.6 1zM9.3 14.9l2.1-.8 1.2 3.4H18v2.3h-7z"/>',
  EMERGENCY_BELL: '<path d="M12 2.6c.9 0 1.6.7 1.6 1.6v.5c2.6.7 4.4 3 4.4 5.8v4.3l1.9 2.4H4.1L6 14.8v-4.3c0-2.8 1.8-5.1 4.4-5.8v-.5c0-.9.7-1.6 1.6-1.6zM9.6 18.6h4.8a2.4 2.4 0 0 1-4.8 0z"/>',
  POLICE: '<path fill-rule="evenodd" d="M12 2.4l7.8 2.8v5.9c0 5-3.2 8.6-7.8 10.5-4.6-1.9-7.8-5.5-7.8-10.5V5.2zM12 7l-1.3 2.8-3 .4 2.2 2.1-.5 3L12 13.9l2.6 1.4-.5-3 2.2-2.1-3-.4z"/>',
  SECURITY_LIGHT: '<path d="M5 21.500V8a5 5 0 0 1 10 0v.6h2.200l2.600 5H9.200l2.600-5H12.600V8a2.600 2.600 0 0 0-5.200 0v13.500z"/>',
  FIRE: '<path d="M13 2.2c.4 3.7 5.7 5.9 5.7 11.6 0 4-3 6.9-6.7 6.9s-6.7-2.9-6.7-6.8c0-2.9 1.5-4.7 2.8-6.4.3 1.6.9 2.5 2 3C10 7.300 10.600 4.200 13 2.200z"/>',
};
const $ = (id) => document.getElementById(id);
const color = (name) => getComputedStyle(document.documentElement).getPropertyValue('--' + name).trim();
const badge = (type) => `<span class="badge"><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[type]}</svg></span>`;
const toLatLng = ({ coordinates: [lng, lat] }) => [lat, lng];
const point = (score) => `${score.toFixed(1)}점`;
const toLatLngs = ({ coordinates }) => coordinates.map(([lng, lat]) => [lat, lng]);
const show = (id, text, error = false) => { $(id).textContent = text; $(id).classList.toggle('error', error); };

/* 서버에 묻는다. 새로 물으면 앞서 물은 것은 취소해서, 가장 최근 답만 화면에 쓴다 */
function latestOnly() {
  let running;
  return async (path, body) => {
    running?.abort();
    running = new AbortController();
    const res = await fetch(API + path, {
      signal: running.signal,
      ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    const answer = await res.json();
    if (!res.ok) throw new Error(answer.message);
    return answer;
  };
}
const askRoute = latestOnly(), askBasis = latestOnly(), askCctv = latestOnly(), askFacility = latestOnly();
const failed = (id) => (e) => {
  if (e.name !== 'AbortError') show(id, e instanceof TypeError ? '서버에 연결하지 못했습니다.' : e.message, true);
};

/* ---------- 지도 ---------- */
const map = L.map('map');
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
}).addTo(map);
new ResizeObserver(() => map.invalidateSize()).observe($('map'));

/* 겹치는 순서: 범위 → 길(400) → 고른 구간 → 점수를 낸 점 → 시설 아이콘(600) → 출발·도착
   범위는 층 전체를 옅게 해서, 원이 여러 개 겹쳐도 더 진해지지 않는다 (점수도 겹친 것은 한 번만 센다) */
const PANES = {
  FIRE: [378, 0.08], POLICE: [379, 0.08], EMERGENCY_BELL: [380, 0.16], SECURITY_LIGHT: [381, 0.3], half: [382, 0.12], CCTV: [383, 0.25],
  rangeLine: [390, 1], focus: [410, 1], points: [420, 1],
};
for (const [name, [zIndex, opacity]] of Object.entries(PANES)) {
  Object.assign(map.createPane(name).style, { zIndex, opacity, pointerEvents: 'none' });
}
const layer = () => L.layerGroup().addTo(map);
const rangeLayer = layer(), routeLayer = layer(), focusLayer = layer(), facilityLayer = layer(), endLayer = layer();

/* ---------- 출발지, 도착지 ---------- */
let ends = [];
function setEnds(points, fit = false) {
  ends = points;
  endLayer.clearLayers();
  ends.forEach((point, i) => {
    const name = i === 0 ? '출발' : '도착';
    L.marker(point, {
      icon: L.divIcon({ className: 'end', html: `<b>${name}</b>`, iconSize: [0, 0] }),
      draggable: true, autoPan: true, zIndexOffset: 100000, title: '끌어서 옮기기',
    }).on('dragend', (e) => {
      const { lat, lng } = e.target.getLatLng();
      ends[i] = [lat, lng];
      $('example').value = '';
      search();
    }).addTo(endLayer);
  });
  show('guide', ['지도에서 출발지를 누르세요. (시흥시, 안산시)', '도착지를 누르세요.', '출발·도착 표시는 끌어서 옮길 수 있습니다.'][ends.length]);
  setRoutes([]);
  search(fit);
}

/* ---------- 길 ---------- */
let routes = [], selected = null;
let basis = null;                 // 점수에 들어간 시설. 구간마다 닿는 비율과 점
let hovered = null, pinned = null; // 마우스를 올린 구간, 눌러서 고정한 구간

async function search(fit = false) {
  if (ends.length < 2) return;
  show('message', '길을 찾는 중입니다.');
  const [origin, destination] = ends.map(([lat, lng]) => ({ lng, lat }));
  try {
    const answer = await askRoute('/route-searches', {
      origin, destination, targetScore: +$('target').value, maxExtraTimeSeconds: $('extra').value * 60,
    });
    setRoutes(answer.routes);
    show('message', selected.targetMet ? '' : '목표 미달: 우회 한도 안에 목표 점수를 넘는 길이 없어, 점수가 가장 높은 길을 보여 줍니다.');
    show('version', `데이터 ${answer.datasetVersion} · 점수 공식 ${selected.scoreModelVersion}`);
    if (fit) map.fitBounds(L.latLngBounds(routes.flatMap((r) => toLatLngs(r.geometry))), { padding: [50, 50] });
    loadBasis();
  } catch (e) {
    if (e.name !== 'AbortError') setRoutes([]);
    failed('message')(e);
  }
}
async function loadBasis() {
  try {
    const ids = new Set(routes.flatMap((r) => r.segments.map((s) => s.segmentId)));
    const answer = await askBasis('/demo/score-basis', { segmentIds: [...ids] });
    const byId = (items, key) => new Map(items.map((item) => [item[key], item]));
    basis = { ...answer, segments: byId(answer.segments, 'segmentId'), facilities: byId(answer.facilities, 'facilityId') };
    show('basisError', '');
    drawFocus();
  } catch (e) { failed('basisError')(e); }
}
function setRoutes(found) {
  routes = found; selected = found[0] ?? null;
  basis = hovered = pinned = null;
  $('segment').hidden = !selected;
  drawRoutes();
}
function select(route) { selected = route; pinned = null; drawRoutes(); }

function drawRoutes() {
  routeLayer.clearLayers();
  if (selected) { // 표시를 놓은 곳에서 길이 시작하는 교차점까지 점선으로 잇는다
    const path = toLatLngs(selected.geometry);
    for (const gap of [[ends[0], path[0]], [ends[1], path.at(-1)]]) {
      L.polyline(gap, { color: color('ink'), weight: 4, dashArray: '1 8', interactive: false }).addTo(routeLayer);
    }
  }
  for (const route of [...routes.filter((r) => r !== selected), ...(selected ? [selected] : [])]) { // 고른 길을 맨 위에
    const on = route === selected, path = toLatLngs(route.geometry);
    L.polyline(path, { color: '#fff', weight: on ? 11 : 8, interactive: false }).addTo(routeLayer);
    L.polyline(path, { color: color(route.kind), weight: on ? 7 : 4, interactive: false }).addTo(routeLayer);
    for (const segment of route.segments) {
      const target = { route, segment };
      L.polyline(toLatLngs(segment.geometry), { weight: 20, opacity: 0, bubblingMouseEvents: false }) // 마우스를 받는 넓은 투명 선
        .bindTooltip(`구간 ${point(segment.score)} · ${Math.round(segment.distanceM)}m`, { sticky: true, offset: [16, -32], className: 'segment-tip' })
        .on('mouseover', () => hover(target))
        .on('mouseout', () => hover(null))
        .on('click', () => { if (route !== selected) select(route); pinned = target; drawFocus(); })
        .addTo(routeLayer);
    }
  }
  $('routes').replaceChildren(...routes.map(routeCard));
  drawFocus();
}
function routeCard(route) {
  const card = document.createElement('button');
  const sameAsFastest = route.kind === 'RECOMMENDED' && !routes.some((r) => r.kind === 'FASTEST'); // 같으면 서버가 빠른 길을 따로 주지 않는다
  card.type = 'button';
  card.className = 'route' + (route === selected ? ' on' : '');
  card.style.setProperty('--color', `var(--${route.kind})`);
  card.setAttribute('aria-pressed', route === selected);
  card.innerHTML = `<b>${KIND[route.kind]}${sameAsFastest ? ' (빠른 길과 같음)' : ''}</b><span class="score">${point(route.score)}</span>
    <span class="sub">${[
      `${Math.round(route.durationSeconds / 60)}분`, `${route.distanceM.toLocaleString()}m`,
      route.extraTimeSeconds ? `${route.extraTimeSeconds}초 더 걸림` : '', route.targetMet ? '목표 달성' : '목표 미달',
    ].filter(Boolean).join(' · ')}</span>`;
  card.onclick = () => select(route);
  return card;
}

/* ---------- 점수 계산과 범위 ---------- */
let leaving;
function hover(target) { // 옆 구간으로 옮겨 갈 때 깜박이지 않게 조금 기다렸다 지운다
  clearTimeout(leaving);
  if (target) { hovered = target; drawFocus(); } else leaving = setTimeout(() => { hovered = null; drawFocus(); }, 120);
}
function drawFocus() {
  rangeLayer.clearLayers();
  focusLayer.clearLayers();
  if (!selected) return;
  if ($('showAll').checked) drawRanges(selected.segments, false);
  const target = hovered ?? pinned;
  if (target) {
    const path = toLatLngs(target.segment.geometry), paint = color(target.route.kind);
    const line = { pane: 'focus', interactive: false };
    L.polyline(path, { ...line, color: '#fff', weight: 17 }).addTo(focusLayer);
    L.polyline(path, { ...line, color: paint, weight: 11 }).addTo(focusLayer);
    for (const end of [path[0], path.at(-1)]) { // 구간이 시작하고 끝나는 교차점
      L.circleMarker(end, { ...line, radius: 5, color: paint, weight: 3, fillColor: '#fff', fillOpacity: 1 }).addTo(focusLayer);
    }
    drawRanges([target.segment], true);
    drawPoints(target.segment);
  }
  $('segmentDetail').innerHTML = target ? segmentDetail(target.segment) : routeDetail(selected);
}
function drawRanges(segments, outline) {
  if (!basis) return;
  const ids = new Set(segments.flatMap((s) => basis.segments.get(s.segmentId).facilityIds));
  const circle = (Shape, center, options) => new Shape(center, { interactive: false, ...options }).addTo(rangeLayer);
  for (const { type, location, rangeM: radius, value } of [...ids].map((id) => basis.facilities.get(id))) {
    const center = toLatLng(location), paint = color(type);
    circle(L.Circle, center, { pane: value === 1 ? type : 'half', radius, stroke: false, fillColor: paint, fillOpacity: 1 });
    circle(L.Circle, center, { pane: 'rangeLine', radius, fill: false, color: paint, weight: outline ? 2 : 1, dashArray: value === 1 ? null : '5 5' });
    if (outline) circle(L.CircleMarker, center, { pane: 'rangeLine', radius: 4, color: '#fff', weight: 1.5, fillColor: paint, fillOpacity: 1 });
  }
}
/* 점수를 낼 때 찍은 점. 비중만큼 칸을 나누고 닿은 시설의 칸만 칠한다. 색이 찬 만큼이 그 자리의 점수다 */
function pointGap(segment) { // 화면에서 점과 점 사이가 몇 픽셀인지
  const count = basis.segments.get(segment.segmentId).points.length;
  const meterPerPixel = (40075016 * Math.cos((map.getCenter().lat * Math.PI) / 180)) / 2 ** (map.getZoom() + 8);
  return segment.distanceM / (count - 1) / meterPerPixel;
}
const MIN_GAP = 8; // 점이 이보다 붙으면 알아볼 수 없어서 그리지 않는다
function drawPoints(segment) {
  if (!basis || pointGap(segment) < MIN_GAP) return;
  const size = Math.max(9, Math.min(17, pointGap(segment) * 0.75));
  for (const { location, values } of basis.segments.get(segment.segmentId).points) {
    const icon = L.divIcon({ className: 'point', html: `<i class="dot" style="--size:${size}px;background:conic-gradient(${slices(values)})"></i>`, iconSize: [0, 0] });
    L.marker(toLatLng(location), { pane: 'points', interactive: false, keyboard: false, icon }).addTo(focusLayer);
  }
}
function slices(values) {
  let angle = 0;
  return basis.items.map(({ type, weight }) => {
    const value = values[type] ?? 0, from = angle;
    angle += 360 * weight;
    return `${value === 0 ? '#fff' : value === 1 ? `var(--${type})` : `color-mix(in srgb, var(--${type}) 40%, #fff)`} ${from}deg ${angle}deg`;
  }).join(', ');
}
/* 점수가 어떻게 나왔는지. 구간은 닿은 점의 수로, 길 전체는 구간의 비율을 길이대로 평균 내서 보여 준다 */
function segmentDetail(segment) {
  const b = basis?.segments.get(segment.segmentId), all = b?.points.length;
  const why = (type) => {
    const near = b.points.filter((p) => p.values[type]), half = near.filter((p) => p.values[type] < 1).length;
    return `점 ${all}개 중 ${near.length}개${half ? `<br>${half === near.length ? '모두' : `${half}개는`} 절반만` : ''}`;
  };
  const help = [
    b && pointGap(segment) < MIN_GAP ? '지도를 확대하면 점수를 낸 점이 보입니다.' : '점에 색이 찬 만큼이 그 자리의 점수입니다.',
    b?.points.some((p) => Object.values(p.values).some((v) => v < 1)) ? '차도용이거나 방향을 모르는 CCTV(점선 원)는 절반만 셉니다.' : '',
  ].join(' ');
  return scoreTable('이 구간', segment, b && ((type) => b.coverage[type]), why, help);
}
function routeDetail(route) {
  const ratio = (type) => route.segments.reduce((sum, s) => sum + s.distanceM * basis.segments.get(s.segmentId).coverage[type], 0)
    / route.segments.reduce((sum, s) => sum + s.distanceM, 0);
  return scoreTable(KIND[route.kind] + ' 전체', route, basis && ratio, (type) => `길의 ${(100 * ratio(type)).toFixed(1)}%`,
    '길에 마우스를 올리면 그 구간의 계산과 시설 범위가 보입니다. 누르면 고정되고, 지도 빈 곳을 누르면 풀립니다.');
}
function scoreTable(name, { score, distanceM }, ratio, why, help) {
  const title = `<strong>${point(score)}</strong> <span class="sub">${name} · ${Math.round(distanceM).toLocaleString()}m</span>`;
  if (!ratio) return title;
  const label = (type, more) => `<td><i class="ring" style="--color:var(--${type})"></i>${NAME[type]}${more}</td>`;
  const used = basis.items.map(({ type, weight, radiusM }) =>
    `<tr>${label(type, ` <small>${radiusM}m 안</small>`)}<td>${why(type)}</td><td>${(100 * weight * ratio(type)).toFixed(1)}<small> / ${Math.round(100 * weight)}</small></td></tr>`);
  const planned = Object.keys(PLANNED).filter((type) => !basis.items.some((item) => item.type === type))
    .map((type) => `<tr class="planned">${label(type, '')}<td colspan="2">추후 추가 예정</td></tr>`);
  return `${title}<table>${used.join('')}${planned.join('')}</table><span class="sub">${help}</span>`;
}

/* ---------- 주변 시설 ---------- */
$('types').innerHTML = Object.entries(NAME).map(([type, name]) => type in PLANNED
  ? `<label class="planned" style="--color:var(--${type})"><input type="checkbox" disabled>${badge(type)}${name} (추후 추가 예정)</label>`
  : `<label style="--color:var(--${type})"><input type="checkbox" value="${type}" checked>${badge(type)}${name}</label>`).join('');
const facilities = new Map(); // 화면에 있는 시설. 지도를 움직여도 그대로 둘 것은 다시 그리지 않는다

async function loadFacilities() {
  const zoom = map.getZoom(), crowded = zoom < 15 ? ['CCTV', 'EMERGENCY_BELL'] : []; // 멀리서는 수가 많은 것을 뺀다
  const checked = [...document.querySelectorAll('#types :checked')].map((c) => c.value);
  const types = zoom < 14 ? [] : checked.filter((type) => !crowded.includes(type));
  const hidden = checked.filter((type) => !types.includes(type)).map((type) => TYPE[type]).join('·');
  const b = map.getBounds();
  const bbox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map((n) => n.toFixed(6));
  const find = (ask, wanted) => wanted.length === 0 ? { items: [] } : ask(`/facilities?${new URLSearchParams({ bbox, types: wanted, limit: 1000 })}`);
  try {
    // 한 번에 1,000개까지라서 가장 많은 CCTV를 따로 묻는다
    const [cctv, others] = await Promise.all([
      find(askCctv, types.filter((type) => type === 'CCTV')), find(askFacility, types.filter((type) => type !== 'CCTV')),
    ]);
    drawFacilities([...cctv.items, ...others.items]);
    show('facilityNote', [
      types.length ? `${facilities.size.toLocaleString()}개 표시` : '', hidden && `지도를 확대하면 ${hidden}도 보입니다`,
      cctv.truncated || others.truncated ? '너무 많아 가운데에서 가까운 것만 보입니다' : '',
    ].filter(Boolean).join('. '));
  } catch (e) { failed('facilityNote')(e); }
}
function drawFacilities(items) {
  const cctvs = items.filter((f) => f.type === 'CCTV').map((f) => f.location.coordinates);
  const besideCctv = ([lng, lat]) => cctvs.some(([x, y]) => Math.hypot((x - lng) * 88300, (y - lat) * 111000) < 8); // 8m 안
  const next = new Map(items.map((f) => [f.facilityId + (f.type === 'EMERGENCY_BELL' && besideCctv(f.location.coordinates) ? '+' : ''), f]));
  for (const [key, marker] of facilities) if (!next.has(key)) { marker.remove(); facilities.delete(key); }
  for (const [key, f] of next) {
    if (facilities.has(key)) continue;
    const beside = key.endsWith('+');
    const icon = L.divIcon({ className: `facility ${f.type}${beside ? ' beside' : ''}`, html: badge(f.type), iconSize: [0, 0] });
    const marker = L.marker(toLatLng(f.location), { icon, title: `${TYPE[f.type]} · ${f.name}`, zIndexOffset: beside ? 1000 : 0 }).bindPopup(() => facilityPopup(f)).addTo(facilityLayer);
    marker.getElement().style.setProperty('--color', `var(--${f.type})`);
    facilities.set(key, marker);
  }
}
function facilityPopup(f) {
  const popup = document.createElement('div');
  for (const text of [`${TYPE[f.type]} · ${f.name}`, f.address, `운영 정보: ${f.operatingInfo ?? '미상'}`, `출처: ${f.source} (${f.referenceDate})`]) {
    if (text) popup.append(Object.assign(document.createElement('div'), { textContent: text }));
  }
  return popup;
}

/* ---------- 조작 ---------- */
const showValues = () => { $('targetText').value = $('target').value + '점'; $('extraText').value = $('extra').value + '분'; };
for (const id of ['target', 'extra']) { $(id).oninput = showValues; $(id).onchange = () => search(); }
$('example').onchange = (e) => {
  if (!e.target.value) return;
  const [a, b, c, d] = e.target.value.split(',').map(Number);
  setEnds([[b, a], [d, c]], true);
};
$('clear').onclick = () => { $('example').value = ''; show('message', ''); setEnds([]); };
$('showAll').onchange = drawFocus;
$('types').onchange = loadFacilities;
map.on('click', ({ latlng: { lat, lng } }) => {
  if (ends.length < 2) setEnds([...ends, [lat, lng]]);
  else { pinned = null; drawFocus(); } // 길이 있을 때는 잘못 눌러도 지워지지 않는다
});
map.on('zoomend', () => {
  const z = map.getZoom();
  $('map').dataset.zoom = z < 16 ? 'far' : z === 16 ? '16' : 'near';
  drawFocus(); // 점 크기를 배율에 맞춘다
});
map.on('moveend', loadFacilities);

showValues();
setEnds([]);
map.setView([37.335, 126.79], 13);

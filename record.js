import { renderFlightCardMarkup } from './card/featured/view.js?v=20260830-shared-2';

const DB_NAME = 'flight-canvas-v2-local';
const STORE_NAME = 'projects';
const DRAFT_KEY = 'record-draft';
const REQUIRED_FIELDS = ['date', 'flightNumber', 'originIata', 'destinationIata'];
const TAG_COLORS = ['#e9573f', '#1677c8', '#16856d', '#d18919', '#8d5fd3', '#db4f8a'];

const state = { flights: [], editingId: null, airports: new Map(), saveTimer: null, filters: { dateFrom:'', dateTo:'', airline:'', timeFrom:'', timeTo:'', aircraft:'' }, editorTarget: { year:'', row:0, column:0 }, editorVisualReady:false };
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function dbGet(key) {
  const db = await openDb();
  const value = await new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return value;
}

async function dbPut(key, value) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    transaction.objectStore(STORE_NAME).put(value, key);
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
  db.close();
}

async function dbDelete(key) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    transaction.objectStore(STORE_NAME).delete(key);
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
  db.close();
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, (character) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' })[character]);
}

function normalizeDate(value) {
  if (value == null || value === '') return '';
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  const compact = String(value).trim().match(/^(\d{4})(\d{2})(\d{2})$/);
  if (compact) return validCalendarDate(compact[1], compact[2], compact[3]);
  if (typeof value === 'number' || /^\d+(\.\d+)?$/.test(String(value).trim())) {
    const serial = Number(value);
    if (serial > 20000 && serial < 80000) return new Date(Date.UTC(1899, 11, 30) + serial * 86400000).toISOString().slice(0, 10);
  }
  const text = String(value).trim().replace(/[年/.]/g, '-').replace(/月/g, '-').replace(/日/g, '').replace(/-+/g, '-');
  const match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!match) return '';
  return validCalendarDate(match[1], match[2], match[3]);
}

function validCalendarDate(year, month, day) {
  const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : '';
}

function normalizeTime(value) {
  let text = String(value || '').trim().replace(/：/g, ':');
  if (/^0?\.\d+$/.test(text)) {
    const minutes = Math.round(Number(text) * 24 * 60) % (24 * 60);
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  }
  if (/^\d{3,4}$/.test(text)) text = `${text.slice(0, -2)}:${text.slice(-2)}`;
  text = text.replace(/^(\d{1,2})[.](\d{2})$/, '$1:$2');
  const match = text.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return '';
  const hour = Number(match[1]); const minute = Number(match[2]);
  return hour < 24 && minute < 60 ? `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}` : '';
}

function normalizeFlight(flight, index = 0) {
  const tagNames = Array.isArray(flight.tagNames)
    ? flight.tagNames.map(String).map((name) => name.trim()).filter(Boolean)
    : String(flight.tags || '').split(/[|,，]/).map((name) => name.trim()).filter(Boolean);
  return {
    id: String(flight.id || `record-${Date.now()}-${index}`),
    enabled: flight.enabled !== false,
    date: normalizeDate(flight.date),
    flightNumber: String(flight.flightNumber || '').trim().toUpperCase(),
    airlineName: String(flight.airlineName || '').trim(),
    originIata: String(flight.originIata || '').trim().toUpperCase().slice(0, 3),
    destinationIata: String(flight.destinationIata || '').trim().toUpperCase().slice(0, 3),
    departureTime: normalizeTime(flight.departureTime),
    arrivalTime: normalizeTime(flight.arrivalTime),
    aircraftType: String(flight.aircraftType || '').trim().toUpperCase(),
    registration: String(flight.registration || '').trim().toUpperCase(),
    distanceKm: Number(flight.distanceKm) || 0,
    remark: String(flight.remark || '').trim(),
    tagNames
  };
}

function isValidFlight(flight) {
  return Boolean(normalizeDate(flight.date) && String(flight.flightNumber || '').trim() && /^[A-Z]{3}$/.test(String(flight.originIata || '').toUpperCase()) && /^[A-Z]{3}$/.test(String(flight.destinationIata || '').toUpperCase()));
}

function dedupKey(flight) {
  return [normalizeDate(flight.date), flight.flightNumber, flight.originIata, flight.destinationIata, flight.departureTime].map((value) => String(value || '').trim().toUpperCase()).join('\u001f');
}

function appendFlights(flights) {
  const known = new Set(state.flights.map(dedupKey));
  let added = 0;
  flights.map(normalizeFlight).filter(isValidFlight).forEach((flight) => {
    const key = dedupKey(flight);
    if (known.has(key)) return;
    known.add(key);
    flight.id = `record-${Date.now()}-${added}-${Math.random().toString(36).slice(2, 7)}`;
    state.flights.push(flight);
    added += 1;
  });
  if (added) { schedulePersist(); renderRecords(); }
  return added;
}

function schedulePersist() {
  $('#save-state').textContent = '正在保存…';
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(async () => {
    try {
      await dbPut(DRAFT_KEY, { schemaVersion: 1, updatedAt: new Date().toISOString(), flights: state.flights });
      $('#save-state').textContent = '已自动保存';
    } catch {
      $('#save-state').textContent = '本次会话未保存';
    }
  }, 180);
}

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('show'), 2600);
}

function airportMatches(query) {
  const text = String(query || '').trim().toUpperCase();
  if (!text) return [];
  return [...state.airports].filter(([code, airport]) => code.includes(text) || airport.name.toUpperCase().includes(text)).slice(0, 7);
}

function resolveAirportCode(value) {
  const text = String(value || '').trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(text)) return text;
  const matches = airportMatches(text);
  return matches.length === 1 ? matches[0][0] : '';
}

function airportName(code) {
  return state.airports.get(String(code || '').toUpperCase())?.name || '三字码或中文机场名';
}

function updateAirportField(kind, showSuggestions = true) {
  const input = $(`#${kind}-iata`); const code = resolveAirportCode(input.value); const suggestions = $(`#${kind}-suggestions`);
  $(`#${kind}-name`).textContent = code ? airportName(code) : '三字码或中文机场名';
  const matches = airportMatches(input.value);
  suggestions.innerHTML = matches.map(([iata, airport]) => `<button type="button" data-airport-code="${escapeHtml(iata)}"><b>${escapeHtml(iata)}</b><span>${escapeHtml(airport.name)}</span></button>`).join('');
  suggestions.classList.toggle('show', showSuggestions && Boolean(input.value.trim()) && Boolean(matches.length));
}

function syncAirportLabels() {
  updateAirportField('origin', false); updateAirportField('destination', false);
}

function formFlight() {
  const data = Object.fromEntries(new FormData($('#flight-form')).entries());
  data.tags = data.tags || '';
  data.originIata = resolveAirportCode(data.originIata);
  data.destinationIata = resolveAirportCode(data.destinationIata);
  return normalizeFlight({ ...data, id: state.editingId || undefined });
}

function setFormFlight(flight) {
  const form = $('#flight-form');
  [...form.elements].forEach((element) => {
    if (!element.name) return;
    const value = element.name === 'tags' ? (flight.tagNames || []).join(', ') : flight[element.name];
    element.value = value ?? '';
  });
  syncAirportLabels();
}

function resetForm() {
  state.editingId = null;
  $('#flight-form').reset();
  $('#save-button-label').textContent = '加入记录';
  $('.save-flight-button b').textContent = '＋';
  $('.save-flight-button').setAttribute('aria-label','加入记录');
  $('.save-flight-button').title = '加入记录';
  $('#cancel-edit').hidden = true;
  $('#form-message').textContent = '';
  syncAirportLabels();
  $('#flight-date').focus();
}

function validateForm(flight) {
  if (!flight.date) return '请选择航班日期。';
  if (!flight.flightNumber) return '请填写航班号。';
  if (!/^[A-Z]{3}$/.test(flight.originIata)) return '出发机场需要填写 3 位 IATA 代码。';
  if (!/^[A-Z]{3}$/.test(flight.destinationIata)) return '到达机场需要填写 3 位 IATA 代码。';
  if (flight.originIata === flight.destinationIata) return '出发与到达机场不能相同。';
  return '';
}

function airlineCode(flight) {
  return String(flight.flightNumber || flight.airlineName || '').trim().toUpperCase().match(/^[A-Z0-9]{2,3}/)?.[0] || '';
}

function filteredFlights() {
  const filters = state.filters;
  return state.flights.filter((flight) => {
    if (filters.dateFrom && flight.date < filters.dateFrom) return false;
    if (filters.dateTo && flight.date > filters.dateTo) return false;
    if (filters.airline && !airlineCode(flight).includes(filters.airline)) return false;
    if (filters.timeFrom && (!flight.departureTime || flight.departureTime < filters.timeFrom)) return false;
    if (filters.timeTo && (!flight.departureTime || flight.departureTime > filters.timeTo)) return false;
    if (filters.aircraft && !String(flight.aircraftType || '').toUpperCase().includes(filters.aircraft)) return false;
    return true;
  });
}

function recordCardMarkup(flight) {
  const title = flight.registration || '';
  const distance = `${Math.round(Number(flight.distanceKm || 0)).toLocaleString('zh-CN')} km`;
  const card = renderFlightCardMarkup({ layout:'landscape', title, aircraftType:flight.aircraftType, flightNumber:flight.flightNumber, date:flight.date, originIata:flight.originIata, originLabel:airportName(flight.originIata), departureTime:flight.departureTime, destinationIata:flight.destinationIata, destinationLabel:airportName(flight.destinationIata), arrivalTime:flight.arrivalTime, distanceLabel:distance, routeColor:'var(--accent)', remark:flight.remark, registration:flight.registration });
  return `<div class="record-flight-slot" data-record-id="${escapeHtml(flight.id)}"><div class="record-card-actions"><button class="edit-record" type="button" data-edit-record="${escapeHtml(flight.id)}" aria-label="编辑 ${escapeHtml(flight.flightNumber)}">✎</button><button class="delete-record" type="button" data-delete-record="${escapeHtml(flight.id)}" aria-label="删除 ${escapeHtml(flight.flightNumber)}">×</button></div><article class="widget widget-featured appearance-inherit" data-card-layout="landscape"><div class="widget-content" data-card-layout="landscape">${card}</div></article></div>`;
}

function updateArchiveViewport() {
  const available = Math.max(160, innerHeight - 72);
  const rows = Math.max(1, Math.floor((available + 22) / 182));
  document.documentElement.style.setProperty('--archive-viewport-height', `${rows * 160 + Math.max(0,rows - 1) * 22}px`);
}

function renderRecords() {
  const visible = filteredFlights().sort((left, right) => String(right.date).localeCompare(String(left.date)) || String(right.departureTime).localeCompare(String(left.departureTime)));
  $('#record-count').textContent = state.flights.length;
  const years = new Map();
  visible.forEach((flight) => { const year = flight.date?.slice(0,4) || '日期未知'; if (!years.has(year)) years.set(year, []); years.get(year).push(flight); });
  const yearEntries = [...years];
  $('#record-list').innerHTML = yearEntries.map(([year, flights], index) => {
    const previousYear = /^\d{4}$/.test(year) ? String(Number(year) - 1) : '';
    return `<section class="year-group" data-year="${escapeHtml(year)}"><div class="year-card-row"><div class="year-marker" aria-label="${escapeHtml(year)} 年，共 ${flights.length} 条航班"><span class="year-marker-previous" aria-hidden="true">⇱ ${escapeHtml(previousYear)}</span><strong>${escapeHtml(year)}</strong><span class="year-marker-current" aria-hidden="true">⇲</span><small>${flights.length} FLIGHTS</small></div>${flights.map(recordCardMarkup).join('')}${index === yearEntries.length - 1 ? '<div class="grid-tail-spacer" aria-hidden="true"></div>' : ''}</div></section>`;
  }).join('');
  updateArchiveViewport();
  mountEditorPlaceholder();
  $('#filter-result-count').textContent = `${visible.length} 条符合`;
  $('#empty-state').hidden = Boolean(visible.length);
  if (!visible.length) $('#empty-state').querySelector('strong').textContent = state.flights.length ? '没有匹配记录' : '还没有航班';
}

function parseCsv(text) {
  const rows = []; let row = []; let value = ''; let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]; const next = text[index + 1];
    if (character === '"' && quoted && next === '"') { value += '"'; index += 1; }
    else if (character === '"') quoted = !quoted;
    else if (character === ',' && !quoted) { row.push(value); value = ''; }
    else if ((character === '\n' || character === '\r') && !quoted) { if (character === '\r' && next === '\n') index += 1; row.push(value); rows.push(row); row = []; value = ''; }
    else value += character;
  }
  row.push(value); rows.push(row); return rows;
}

function rowsToFlights(rows) {
  if (!rows.length) return [];
  const normal = (value) => String(value || '').trim().toLowerCase().replace(/[\s_.-]/g, '');
  const aliases = {
    date:['date','日期','起飞日期'], flightNumber:['flightnumber','flightno','no','航班号'], tags:['tags','tag','标签'],
    departureTime:['departuretime','departure','起飞时间','depttime'], originIata:['originiata','origin','出发机场','出发iata','dept'],
    arrivalTime:['arrivaltime','arrival','到达时间','dsttime'], destinationIata:['destinationiata','destination','到达机场','到达iata','dst'],
    distanceKm:['distancekm','distance','距离','距离km','mileage'], aircraftType:['aircrafttype','aircraft','机型'],
    registration:['registration','reg','注册号'], remark:['remark','备注','注释'], airlineName:['airlinename','airline','航司','航空公司']
  };
  const headers = rows[0].map(normal);
  const indexes = Object.fromEntries(Object.entries(aliases).map(([key, names]) => [key, headers.findIndex((header) => names.map(normal).includes(header))]));
  return rows.slice(1).filter((row) => row.some((cell) => String(cell ?? '').trim())).map((row, index) => {
    const get = (key) => indexes[key] >= 0 ? row[indexes[key]] : '';
    return normalizeFlight({ id:`loaded-${Date.now()}-${index}`, date:get('date'), flightNumber:get('flightNumber'), tags:get('tags'), departureTime:get('departureTime'), originIata:get('originIata'), arrivalTime:get('arrivalTime'), destinationIata:get('destinationIata'), distanceKm:get('distanceKm'), aircraftType:get('aircraftType'), registration:get('registration'), remark:get('remark'), airlineName:get('airlineName') }, index);
  });
}

async function readZipEntry(bytes, entry) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const offset = entry.localOffset;
  if (view.getUint32(offset, true) !== 0x04034b50) throw new Error('XLSX 文件结构无效。');
  const nameLength = view.getUint16(offset + 26, true);
  const extraLength = view.getUint16(offset + 28, true);
  const start = offset + 30 + nameLength + extraLength;
  const compressed = bytes.slice(start, start + entry.compressedSize);
  if (entry.compression === 0) return compressed;
  if (entry.compression !== 8 || typeof DecompressionStream !== 'function') throw new Error('当前浏览器无法解压 XLSX。');
  const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function readXlsxRows(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);
  let eocd = -1;
  for (let offset = bytes.length - 22; offset >= Math.max(0, bytes.length - 65557); offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) { eocd = offset; break; }
  }
  if (eocd < 0) throw new Error('无法识别 XLSX 压缩包。');
  const entryCount = view.getUint16(eocd + 10, true);
  let cursor = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder('utf-8');
  const entries = new Map();
  for (let index = 0; index < entryCount; index += 1) {
    if (view.getUint32(cursor, true) !== 0x02014b50) break;
    const compression = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(bytes.slice(cursor + 46, cursor + 46 + nameLength));
    entries.set(name, { compression, compressedSize, localOffset });
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  const xmlFor = async (name) => {
    const entry = entries.get(name); if (!entry) return null;
    return new DOMParser().parseFromString(decoder.decode(await readZipEntry(bytes, entry)), 'application/xml');
  };
  const sharedXml = await xmlFor('xl/sharedStrings.xml');
  const shared = sharedXml ? [...sharedXml.getElementsByTagName('si')].map((item) => [...item.getElementsByTagName('t')].map((node) => node.textContent || '').join('')) : [];
  const sheetName = [...entries.keys()].filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name)).sort()[0];
  const sheet = sheetName ? await xmlFor(sheetName) : null;
  if (!sheet) throw new Error('XLSX 中没有工作表。');
  const columnIndex = (reference) => {
    let result = 0;
    for (const character of String(reference || '').match(/[A-Z]+/i)?.[0] || '') result = result * 26 + character.toUpperCase().charCodeAt(0) - 64;
    return Math.max(0, result - 1);
  };
  return [...sheet.getElementsByTagName('row')].map((row) => {
    const values = [];
    [...row.getElementsByTagName('c')].forEach((cell) => {
      const index = columnIndex(cell.getAttribute('r'));
      const type = cell.getAttribute('t');
      const raw = cell.getElementsByTagName('v')[0]?.textContent ?? '';
      values[index] = type === 's' ? (shared[Number(raw)] ?? '') : type === 'inlineStr' ? [...cell.getElementsByTagName('t')].map((node) => node.textContent || '').join('') : raw;
    });
    return values.map((value) => value ?? '');
  });
}

async function importFile(file) {
  if (!file) return;
  try {
    const name = file.name.toLowerCase();
    let flights = [];
    if (name.endsWith('.xlsx')) {
      flights = rowsToFlights(await readXlsxRows(await file.arrayBuffer()));
    } else if (name.endsWith('.xls')) {
      throw new Error('旧版 XLS 暂不支持，请另存为 XLSX 或 CSV。');
    } else if (name.endsWith('.json') || name.endsWith('.flightcanvas')) {
      const data = JSON.parse(await file.text());
      flights = Array.isArray(data) ? data : data.flights;
      if (!Array.isArray(flights)) throw new Error('JSON 中没有找到航班数组。');
    } else flights = rowsToFlights(parseCsv(await file.text()));
    const valid = flights.map(normalizeFlight).filter(isValidFlight);
    const added = appendFlights(valid);
    showToast(`已追加 ${added} 条航班${flights.length - valid.length ? `，跳过 ${flights.length - valid.length} 条缺少必填项的记录` : ''}。`);
  } catch (error) { showToast(error.message || '数据加载失败。'); }
}

async function loadAppCache(appId) {
  try {
    const project = await dbGet(`current-project:${appId}`);
    if (!project?.flights?.length) throw new Error(`${appId === 'sillage' ? 'Sillage' : 'Calque'} 暂无已保存航班。`);
    const tags = new Map((project.tags || []).map((tag) => [tag.id, tag.name]));
    const flights = project.flights.map((flight) => ({ ...flight, tagNames:(flight.tagIds || []).map((id) => tags.get(id)).filter(Boolean) }));
    const added = appendFlights(flights);
    showToast(`已从 ${appId === 'sillage' ? 'Sillage' : 'Calque'} 追加 ${added} 条航班。`);
  } catch (error) { showToast(error.message || '读取缓存失败。'); }
}

async function transferTo(appId) {
  if (!state.flights.length) { showToast('请先录入至少一条航班。'); return; }
  const invalid = state.flights.filter((flight) => !isValidFlight(flight));
  if (invalid.length) { showToast(`有 ${invalid.length} 条记录缺少日期、航班号或起降机场。`); return; }
  try {
    await dbPut(`record-transfer:${appId}`, { schemaVersion:1, createdAt:new Date().toISOString(), flights:state.flights });
    window.location.href = `./${appId}/`;
  } catch { showToast('无法写入本地缓存，请检查浏览器存储权限。'); }
}

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function exportCsv() {
  const exportFlights = filteredFlights();
  if (!exportFlights.length) { showToast('当前筛选范围内没有可导出的航班。'); return; }
  const headers = ['Date','No.','tags','dept.time','dept.','dst.time','dst','mileage','aircraftType','Reg.','Remark','airlineName'];
  const rows = exportFlights.map((flight) => [flight.date,flight.flightNumber,flight.tagNames.join('|'),flight.departureTime,flight.originIata,flight.arrivalTime,flight.destinationIata,flight.distanceKm || '',flight.aircraftType,flight.registration,flight.remark,flight.airlineName]);
  const content = '\ufeff' + [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([content], { type:'text/csv;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = `flight-records-${new Date().toISOString().slice(0,10)}.csv`; link.click(); URL.revokeObjectURL(url);
}

function syncFilters() {
  state.filters.dateFrom = normalizeDate($('#filter-date-from').value);
  state.filters.dateTo = normalizeDate($('#filter-date-to').value);
  state.filters.airline = $('#filter-airline').value.trim().toUpperCase();
  state.filters.timeFrom = normalizeTime($('#filter-time-from').value);
  state.filters.timeTo = normalizeTime($('#filter-time-to').value);
  state.filters.aircraft = $('#filter-aircraft').value.trim().toUpperCase();
  renderRecords();
}

function resetFilters() {
  $$('#filter-drawer input').forEach((input) => { input.value = ''; });
  state.filters = { dateFrom:'', dateTo:'', airline:'', timeFrom:'', timeTo:'', aircraft:'' };
  renderRecords();
}

function setFilterDrawer(open) {
  const active = Boolean(open);
  $('#filter-drawer').classList.toggle('open', active);
  $('#filter-drawer').setAttribute('aria-hidden', String(!active));
  $('#filter-toggle').setAttribute('aria-expanded', String(active));
}

const PANEL_POSITION_KEY = 'flight-canvas-record-grid-position-v7';

function gridMetrics(row) {
  const style = getComputedStyle(row);
  const tracks = style.gridTemplateColumns.split(' ').filter((track) => Number.parseFloat(track) > 1);
  const cell = Number.parseFloat(tracks[0]) || 320;
  const gap = Number.parseFloat(style.columnGap) || 0;
  const rowGap = Number.parseFloat(style.rowGap) || 0;
  const columns = Math.max(2,tracks.length);
  const offsetX = Math.max(0,(row.clientWidth-columns*cell-Math.max(0,columns-1)*gap)/2);
  return { cell, gap, rowGap, columns, offsetX };
}

function maximumEditorRow(row, columns) {
  const flightCount = row.querySelectorAll('.record-flight-slot').length;
  const occupiedItems = flightCount + 1;
  const flightRows = Math.max(1, Math.ceil(occupiedItems / Math.max(1, columns)));
  return Math.max(0, flightRows - 1);
}

function mountEditorPlaceholder(forceVisualSync = false) {
  document.querySelector('#editor-grid-placeholder')?.remove();
  const groups = $$('.year-group');
  if (!groups.length) return;
  let group = groups.find((item) => item.dataset.year === state.editorTarget.year) || groups[0];
  const row = group.querySelector('.year-card-row');
  state.editorTarget.year = group.dataset.year;
  const placeholder = document.createElement('div');
  placeholder.id = 'editor-grid-placeholder'; placeholder.className = 'editor-grid-placeholder';
  const { columns } = gridMetrics(row);
  state.editorTarget.column = Math.max(0, Math.min(columns-2, Number(state.editorTarget.column) || 0));
  state.editorTarget.row = Math.max(0, Math.min(maximumEditorRow(row, columns), Number(state.editorTarget.row) || 0));
  placeholder.style.gridColumn = `${state.editorTarget.column + 1} / span 2`;
  placeholder.style.gridRow = `${state.editorTarget.row + 1} / span 2`;
  row.prepend(placeholder);
  requestAnimationFrame(() => {
    const panel = $('#floating-entry');
    panel.style.setProperty('--entry-grid-width', '640px');
    panel.style.setProperty('--entry-grid-height', '320px');
    if (!state.editorVisualReady || forceVisualSync) {
      const box = placeholder.getBoundingClientRect();
      // Native flight cards sit 9px inside their 320px grid slots. Align the
      // editor's visible surface to that same inset while the hole keeps its
      // full two-slot footprint.
      panel.style.left = `${box.left + 9}px`;
      panel.style.top = `${box.top + 9}px`;
      state.editorVisualReady = true;
    }
  });
}

function savePanelPosition() {
  try { localStorage.setItem(PANEL_POSITION_KEY, JSON.stringify({ target:state.editorTarget })); } catch { /* optional */ }
}

function restorePanelPosition() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(PANEL_POSITION_KEY) || 'null'); } catch { /* use default */ }
  if (saved?.target) state.editorTarget = { ...state.editorTarget, ...saved.target };
}

function dropEditorAt(clientX, clientY) {
  const panel = $('#floating-entry'); panel.style.pointerEvents = 'none';
  let row = document.elementsFromPoint(clientX, clientY).map((element) => element.closest?.('.year-card-row')).find(Boolean);
  panel.style.pointerEvents = '';
  if (!row) row = $$('.year-card-row').sort((left, right) => Math.abs(left.getBoundingClientRect().top-clientY)-Math.abs(right.getBoundingClientRect().top-clientY))[0];
  if (!row) return;
  const box = row.getBoundingClientRect(); const { cell, gap, rowGap, columns, offsetX } = gridMetrics(row);
  const gridLeft = box.left + offsetX;
  const gridRow = Math.max(0, Math.min(maximumEditorRow(row, columns), Math.floor((clientY-box.top)/(cell+rowGap))));
  const column = Math.max(0,Math.min(columns-2,Math.floor((clientX-gridLeft)/(cell+gap))));
  state.editorTarget = { year:row.closest('.year-group').dataset.year, row:gridRow, column };
  mountEditorPlaceholder(true);
  savePanelPosition();
}

function syncEditorHoleToViewport() {
  const panel = $('#floating-entry');
  const groups = $$('.year-group');
  if (!groups.length || panel.classList.contains('dragging')) return;
  const panelBox = panel.getBoundingClientRect();
  const centerY = panelBox.top + panelBox.height / 2;
  const visualHoleTop = panelBox.top - 9;
  let group = groups.find((item) => { const box=item.querySelector('.year-card-row').getBoundingClientRect(); return centerY >= box.top && centerY <= box.bottom; });
  if (!group) group = groups.sort((left,right) => {
    const a=left.querySelector('.year-card-row').getBoundingClientRect(),b=right.querySelector('.year-card-row').getBoundingClientRect();
    return Math.abs((a.top+a.bottom)/2-centerY)-Math.abs((b.top+b.bottom)/2-centerY);
  })[0];
  const row = group.querySelector('.year-card-row');
  const box = row.getBoundingClientRect();
  const { cell, gap, rowGap, columns, offsetX } = gridMetrics(row);
  const gridLeft = box.left + offsetX;
  const next = {
    year:group.dataset.year,
    row:Math.max(0,Math.min(maximumEditorRow(row, columns),Math.round((visualHoleTop-box.top)/(cell+rowGap)))),
    column:Math.max(0,Math.min(columns-2,Math.round((panelBox.left-gridLeft)/(cell+gap))))
  };
  if (next.year === state.editorTarget.year && next.row === state.editorTarget.row && next.column === state.editorTarget.column) return;
  state.editorTarget = next;
  mountEditorPlaceholder(false);
  savePanelPosition();
}

function bindFloatingPanel() {
  const panel = $('#floating-entry'); let drag = null; let suppressClick = false; let lastAutoScroll = 0;
  panel.addEventListener('click', (event) => { if (suppressClick) { event.preventDefault(); event.stopPropagation(); } }, true);
  panel.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const box = panel.getBoundingClientRect();
    drag = { pointerId:event.pointerId, startX:event.clientX, startY:event.clientY, offsetX:event.clientX-box.left, offsetY:event.clientY-box.top, moved:false };
    panel.setPointerCapture(event.pointerId);
  });
  panel.addEventListener('pointermove', (event) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.moved && Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY) < 2) return;
    drag.moved = true; panel.classList.add('dragging'); event.preventDefault();
    const left = Math.max(0,Math.min(innerWidth-panel.offsetWidth,event.clientX-drag.offsetX));
    const top = Math.max(72,Math.min(innerHeight-panel.offsetHeight,event.clientY-drag.offsetY));
    panel.style.left=`${left}px`; panel.style.top=`${top}px`;
    const scroller = $('#record-list'); const scrollBox = scroller.getBoundingClientRect(); const now = performance.now();
    if (now-lastAutoScroll > 150) {
      if (event.clientY > scrollBox.bottom-54 && scroller.scrollTop < scroller.scrollHeight-scroller.clientHeight) { scroller.scrollBy({top:182,behavior:'auto'}); lastAutoScroll=now; }
      else if (event.clientY < scrollBox.top+54 && scroller.scrollTop > 0) { scroller.scrollBy({top:-182,behavior:'auto'}); lastAutoScroll=now; }
    }
  });
  const finish = (event) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const moved = drag.moved; drag = null; panel.classList.remove('dragging');
    if (moved) { suppressClick = true; event.preventDefault(); dropEditorAt(event.clientX,event.clientY); setTimeout(() => { suppressClick = false; }, 0); }
  };
  panel.addEventListener('pointerup', finish); panel.addEventListener('pointercancel', finish);
  window.addEventListener('resize', () => { updateArchiveViewport(); mountEditorPlaceholder(); });
}

function scrollSnapPoints() {
  const scroller = $('#record-list'); const scrollerBox = scroller.getBoundingClientRect();
  const rowTops = [...new Set($$('.record-flight-slot').map((element) => Math.round(element.getBoundingClientRect().top - scrollerBox.top + scroller.scrollTop)))].sort((left,right) => left-right);
  const base = rowTops[0] || 0;
  const points = [0,...rowTops.map((top) => Math.max(0,top-base))];
  const maximum = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
  points.push(maximum);
  return [...new Set(points)].sort((left, right) => left - right);
}

function bindDiscreteScroll() {
  let locked = false; let settleTimer = null; let programmatic = false;
  const scroller = $('#record-list');
  const settle = () => {
    if (programmatic) return;
    requestAnimationFrame(() => requestAnimationFrame(syncEditorHoleToViewport));
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => {
      const points=scrollSnapPoints(); const nearest=points.reduce((best,point)=>Math.abs(point-scroller.scrollTop)<Math.abs(best-scroller.scrollTop)?point:best,points[0]||0);
      if (Math.abs(nearest-scroller.scrollTop)>1) { programmatic=true; scroller.scrollTo({top:nearest,behavior:'auto'}); requestAnimationFrame(()=>requestAnimationFrame(()=>{programmatic=false;syncEditorHoleToViewport();})); }
    },90);
  };
  scroller.addEventListener('scroll', settle, { passive:true });
  window.addEventListener('wheel', (event) => {
    if (event.ctrlKey || Math.abs(event.deltaY) < 3 || event.target.closest('#filter-drawer')) return;
    event.preventDefault();
    if (locked) return;
    const points = scrollSnapPoints(); const current = scroller.scrollTop; const direction = event.deltaY > 0 ? 1 : -1;
    const next = direction > 0 ? points.find((point) => point > current + 2) : [...points].reverse().find((point) => point < current - 2);
    if (next == null) return;
    locked = true;
    const activeRow = document.querySelector(`.year-group[data-year="${CSS.escape(state.editorTarget.year)}"] .year-card-row`) || $('.year-card-row');
    if (activeRow) {
      const { columns } = gridMetrics(activeRow);
      state.editorTarget.row = Math.max(0,Math.min(maximumEditorRow(activeRow,columns),Number(state.editorTarget.row||0)+direction));
      mountEditorPlaceholder(false);
      savePanelPosition();
    }
    programmatic = true;
    scroller.scrollTo({ top:next, behavior:'auto' });
    setTimeout(() => { locked = false; programmatic = false; }, 140);
  }, { passive:false });
}

async function loadAirports() {
  try {
    const rows = parseCsv(await (await fetch('./assets/airports.csv')).text());
    const headers = rows[0]; const codeIndex = headers.indexOf('IATA'); const nameIndex = headers.findIndex((header) => header.includes('简名'));
    rows.slice(1).forEach((row) => { const code = String(row[codeIndex] || '').trim().toUpperCase(); if (code) state.airports.set(code, { name:String(row[nameIndex] || code).trim() }); });
    syncAirportLabels();
  } catch { /* Airport names are optional; IATA entry remains usable. */ }
}

function bindEvents() {
  $('#flight-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const flight = formFlight(); const error = validateForm(flight); $('#form-message').textContent = error;
    if (error) return;
    if (state.editingId) {
      const index = state.flights.findIndex((item) => item.id === state.editingId);
      if (index >= 0) state.flights[index] = { ...flight, id:state.editingId };
      showToast('航班记录已更新。');
    } else {
      if (state.flights.some((item) => dedupKey(item) === dedupKey(flight))) { $('#form-message').textContent = '这条航班已经存在。'; return; }
      flight.id = `record-${Date.now()}-${Math.random().toString(36).slice(2,7)}`;
      state.flights.unshift(flight); showToast('航班已加入记录。');
    }
    schedulePersist(); renderRecords(); resetForm();
  });
  $('#cancel-edit').addEventListener('pointerdown', (event) => { event.stopPropagation(); resetForm(); });
  $('#cancel-edit').addEventListener('click', resetForm);
  ['origin','destination'].forEach((kind) => {
    const input = $(`#${kind}-iata`); const suggestions = $(`#${kind}-suggestions`);
    input.addEventListener('input', () => updateAirportField(kind, true));
    input.addEventListener('focus', () => updateAirportField(kind, true));
    input.addEventListener('blur', () => setTimeout(() => {
      const code = resolveAirportCode(input.value);
      if (code) input.value = code;
      updateAirportField(kind, false);
    }, 120));
    suggestions.addEventListener('mousedown', (event) => {
      const button = event.target.closest('[data-airport-code]'); if (!button) return;
      event.preventDefault(); input.value = button.dataset.airportCode; updateAirportField(kind, false);
    });
  });
  ['#flight-date','[name="departureTime"]','[name="arrivalTime"]'].forEach((selector) => $(selector).addEventListener('blur', (event) => {
    const normalized = selector === '#flight-date' ? normalizeDate(event.target.value) : normalizeTime(event.target.value);
    if (normalized) event.target.value = normalized;
  }));
  $('#record-list').addEventListener('click', (event) => {
    const edit = event.target.closest('[data-edit-record]'); const remove = event.target.closest('[data-delete-record]');
    if (edit) {
      const flight = state.flights.find((item) => item.id === edit.dataset.editRecord); if (!flight) return;
      state.editingId = flight.id; setFormFlight(flight); $('#save-button-label').textContent = '保存修改'; $('.save-flight-button b').textContent = '✓'; $('.save-flight-button').setAttribute('aria-label','保存修改'); $('.save-flight-button').title = '保存修改'; $('#cancel-edit').hidden = false; $('#flight-date').focus();
    }
    if (remove) {
      const flight = state.flights.find((item) => item.id === remove.dataset.deleteRecord); if (!flight || !confirm(`删除 ${flight.flightNumber} ${flight.originIata}–${flight.destinationIata}？`)) return;
      state.flights = state.flights.filter((item) => item.id !== flight.id); if (state.editingId === flight.id) resetForm(); schedulePersist(); renderRecords();
    }
  });
  $('#existing-file').addEventListener('change', (event) => { const file = event.target.files[0]; event.target.value = ''; importFile(file); });
  ['dragenter','dragover'].forEach((name) => $('#file-drop').addEventListener(name, (event) => { event.preventDefault(); $('#file-drop').classList.add('dragging'); }));
  ['dragleave','drop'].forEach((name) => $('#file-drop').addEventListener(name, (event) => { event.preventDefault(); $('#file-drop').classList.remove('dragging'); if (name === 'drop') importFile(event.dataTransfer.files[0]); }));
  $$('[data-transfer]').forEach((button) => button.addEventListener('click', () => transferTo(button.dataset.transfer)));
  $('#filter-toggle').addEventListener('click', () => setFilterDrawer($('#filter-toggle').getAttribute('aria-expanded') !== 'true'));
  $$('#filter-drawer input').forEach((input) => input.addEventListener('input', syncFilters));
  ['#filter-date-from','#filter-date-to'].forEach((selector) => $(selector).addEventListener('blur', (event) => { const value=normalizeDate(event.target.value); if(value) event.target.value=value; syncFilters(); }));
  ['#filter-time-from','#filter-time-to'].forEach((selector) => $(selector).addEventListener('blur', (event) => { const value=normalizeTime(event.target.value); if(value) event.target.value=value; syncFilters(); }));
  $('#reset-filters').addEventListener('click', resetFilters);
  $('#export-filtered').addEventListener('click', exportCsv);
  $('#clear-all').addEventListener('click', async () => {
    if (!state.flights.length || !confirm('确认清空 Record 中的全部航班？此操作无法撤销。')) return;
    state.flights = []; resetForm(); renderRecords(); await dbDelete(DRAFT_KEY); $('#save-state').textContent = '已清空'; showToast('全部记录已清空。');
  });
}

async function initialize() {
  bindEvents();
  bindFloatingPanel();
  bindDiscreteScroll();
  restorePanelPosition();
  await loadAirports();
  try {
    const draft = await dbGet(DRAFT_KEY);
    if (Array.isArray(draft?.flights)) state.flights = draft.flights.map(normalizeFlight).filter(isValidFlight);
  } catch { $('#save-state').textContent = '本次会话未保存'; }
  renderRecords();
}

initialize();

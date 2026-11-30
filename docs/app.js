import { tools, execute } from './vision.js';
import { sampleImage, pcbSampleImage, readImage } from './sample.js';
import { createGraphView, fit, frame, zoom, symbol, measureNodes } from './graph-view.js';
import { computeLayout } from './editor/auto-layout.js';

const $ = selector => document.querySelector(selector);
const state = { graph: [], results: new Map(), selected: 6 };
let api, source, nextId, sourceName, showRaw = false, fileRequest = 0, runTimer = null, currentPreset = 'washer';
const library = $('#nlist');
const preview = $('#preview');
const THEMES = ['dark', 'light', 'deep'];
let themeIndex = 0;

const PRESETS = {
  washer: {
    name: 'Washer inspection',
    sourceName: 'Washer sample',
    makeSource: sampleImage,
    selected: 6,
    graph: () => [
      { id: 1, type: 'start', x: 0, y: 120, input: null },
      { id: 2, type: 'blur', x: 280, y: 120, input: 1, value: 1 },
      { id: 3, type: 'threshold', x: 560, y: 120, input: 2, value: 105, props: true },
      { id: 4, type: 'morph', x: 840, y: 120, input: 3, value: 2, mode: 'open' },
      { id: 5, type: 'contours', x: 1120, y: 120, input: 4, value: 400 },
      { id: 6, type: 'verdict', x: 1400, y: 120, input: 5, value: 6, maxValue: 6 }
    ]
  },
  pcb: {
    name: 'PCB pad inspection',
    sourceName: 'PCB sample (8 pads)',
    makeSource: pcbSampleImage,
    selected: 5,
    graph: () => [
      { id: 1, type: 'start', x: 0, y: 120, input: null },
      { id: 2, type: 'threshold', x: 280, y: 120, input: 1, value: 135, props: true },
      { id: 3, type: 'morph', x: 560, y: 120, input: 2, value: 2, mode: 'open' },
      { id: 4, type: 'contours', x: 840, y: 120, input: 3, value: 250 },
      { id: 5, type: 'verdict', x: 1120, y: 120, input: 4, value: 8, maxValue: 8 }
    ]
  },
  edges: {
    name: 'Edge detection (Canny)',
    sourceName: 'Washer sample',
    makeSource: sampleImage,
    selected: 3,
    graph: () => [
      { id: 1, type: 'start', x: 0, y: 120, input: null },
      { id: 2, type: 'blur', x: 280, y: 120, input: 1, value: 2 },
      { id: 3, type: 'canny', x: 560, y: 120, input: 2, value: 60, props: true }
    ]
  }
};

function message(text, kind = 'ready') {
  $('#message').textContent = text;
  $('#lamp').className = kind;
}
function updateVerdictBadge() {
  const pill = $('#verdict-pill');
  const verdictNodes = state.graph.filter(n => n.type === 'verdict');
  const activeResult = state.results.get(state.selected);
  const verdictResult = activeResult?.verdict
    ? activeResult
    : verdictNodes.map(n => state.results.get(n.id)).find(r => r?.verdict);
  if (!verdictResult?.verdict) {
    pill.hidden = true;
    return;
  }
  pill.hidden = false;
  pill.dataset.verdict = verdictResult.verdict;
  pill.textContent = verdictResult.verdict === 'pass' ? 'VERDICT: PASS' : 'VERDICT: FAIL';
}
function display() {
  const n = state.graph.find(n => n.id === state.selected) || state.graph[0];
  const r = n ? state.results.get(n.id) : null;
  const showSource = showRaw || !api;
  const image = showSource ? source : r?.image;
  const ctx = preview.getContext('2d');
  preview.width = image?.width || source.width;
  preview.height = image?.height || source.height;
  if (image) ctx.drawImage(image, 0, 0);
  $('#stage').textContent = showSource ? sourceName : (n ? tools[n.type].name : '');
  $('#dim').textContent = image ? image.width + ' × ' + image.height + ' px' : '';
  $('#raw').setAttribute('aria-pressed', showRaw);
  $('#output').setAttribute('aria-pressed', !showRaw);
  $('#object-count').textContent = !showRaw && r?.objects ? r.text : '';
  updateVerdictBadge();
  const details = $('#details');
  details.replaceChildren();
  if (!showRaw && r?.objects?.length) {
    const t = document.createElement('table');
    t.innerHTML = '<thead><tr><th>Object</th><th title="Area enclosed by the external contour, including holes">Outer area (px²)</th><th>Size (px)</th></tr></thead>';
    const body = t.createTBody();
    r.objects.forEach(({ area, box }, index) => {
      const row = body.insertRow();
      for (const val of [String(index + 1).padStart(2, '0'), Math.round(area).toLocaleString('en-US'), box.width + ' × ' + box.height]) row.insertCell().textContent = val;
    });
    details.append(t);
    if (r.count > r.objects.length) details.append('Showing the first ' + r.objects.length + ' objects.');
  } else {
    const p = document.createElement('p');
    p.textContent = showRaw ? sourceName + ' · ' + source.width + ' × ' + source.height + ' px' : r?.text || (api ? 'Ready to run.' : 'Loading OpenCV…');
    details.append(p);
  }
  $('#graph-stats').textContent = state.graph.length + ' nodes · ' + state.graph.filter(x => x.input != null).length + ' links';
}
function run() {
  if (!api) return;
  clearTimeout(runTimer);
  runTimer = null;
  try {
    const begin = performance.now();
    state.results = execute(api, state.graph, source);
    const elapsed = Math.round(performance.now() - begin);
    const missing = [...state.results.values()].filter(r => !r.image).length;
    const failedVerdict = [...state.results.values()].some(r => r.verdict === 'fail');
    if (missing) {
      message(missing + ' disconnected node' + (missing === 1 ? '' : 's') + '. Connect an image input.', '');
    } else if (failedVerdict) {
      message('Run succeeded · Verdict FAIL · ' + elapsed + ' ms', 'error');
    } else {
      message('Run complete · ' + elapsed + ' ms', 'ready');
    }
  } catch (err) {
    state.results.clear();
    message('Run failed · ' + (err.message || String(err)), 'error');
  }
  graphView.paint();
  display();
}
function scheduleRun() {
  clearTimeout(runTimer);
  runTimer = setTimeout(run, 35);
}
function select(id) {
  state.selected = id;
  showRaw = false;
  graphView.paint();
  display();
}
function palette(open) {
  document.body.classList.toggle('no-side', !open);
  $('#palette-toggle').classList.toggle('on', open);
  $('#palette-toggle').setAttribute('aria-expanded', open);
  if (open) $('#search').focus();
}
function add(type) {
  if (state.graph.length >= 24) { message('This demo supports 24 nodes.', ''); return; }
  const parent = state.graph.find(n => n.id === state.selected) || state.graph[0];
  const spec = tools[type];
  const node = {
    id: nextId++,
    type,
    value: spec.value,
    ...(spec.maxValue !== undefined ? { maxValue: spec.maxValue } : {}),
    ...(spec.mode !== undefined ? { mode: spec.mode } : {}),
    input: parent.id,
    x: parent.x + 274,
    y: parent.y
  };
  while (state.graph.some(n => Math.abs(n.x - node.x) < 235 && Math.abs(n.y - node.y) < 175)) node.y += 180;
  state.graph.push(node);
  state.selected = node.id;
  showRaw = false;
  palette(false);
  graphView.render();
  frame(node.id);
  run();
  display();
}
function remove(id) {
  if (state.graph.find(n => n.id === id)?.type === 'start') return;
  state.graph = state.graph.filter(n => n.id !== id);
  for (const n of state.graph) if (n.input === id) n.input = null;
  if (state.selected === id) state.selected = state.graph[0].id;
  graphView.cancel();
  graphView.render();
  run();
  display();
}
function connect(id, target) {
  const node = state.graph.find(n => n.id === target);
  if (!node || node.type === 'start') return;
  let p = state.graph.find(n => n.id === id);
  if (!p) return;
  while (p) {
    if (p.id === target) { message('A connection cannot form a cycle.', ''); return; }
    p = state.graph.find(n => n.id === p.input);
  }
  node.input = id;
  graphView.drawWires();
  run();
  display();
}
function disconnect(id) {
  state.graph.find(n => n.id === id).input = null;
  graphView.drawWires();
  run();
  display();
}
function autoLayout() {
  const sizes = measureNodes();
  const links = state.graph
    .filter(n => n.input != null)
    .map((n, idx) => ({ id: String(idx + 1), from: [String(n.input), 'out'], to: [String(n.id), 'in'] }));
  const layout = computeLayout({
    nodes: state.graph.map(n => ({ id: String(n.id), type: n.type, x: n.x, y: n.y })),
    links,
    sizes,
    options: { direction: 'LR', gridSize: 20, gapX: 68, gapY: 42 }
  });
  for (const n of state.graph) {
    const pos = layout.nodes[String(n.id)];
    if (pos) { n.x = pos.x; n.y = pos.y; }
  }
  graphView.render();
  fit();
  message('Auto-layout applied via SightForge layout engine.', 'ready');
}
function exportJson() {
  const payload = {
    schema: 'sightforge-web-demo-v1',
    preset: currentPreset,
    source: sourceName,
    nodes: state.graph.map(({ id, type, x, y, value, maxValue, mode }) => ({
      id: String(id),
      type,
      x: Math.round(x),
      y: Math.round(y),
      params: {
        ...(value !== undefined ? { value } : {}),
        ...(maxValue !== undefined ? { maxValue } : {}),
        ...(mode !== undefined ? { mode } : {})
      }
    })),
    links: state.graph
      .filter(n => n.input != null)
      .map((n, idx) => ({ id: String(idx + 1), from: [String(n.input), 'image'], to: [String(n.id), 'image'] }))
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'sightforge-' + currentPreset + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  message('Exported graph JSON (' + payload.nodes.length + ' nodes).', 'ready');
}
function cycleTheme() {
  themeIndex = (themeIndex + 1) % THEMES.length;
  const theme = THEMES[themeIndex];
  document.documentElement.dataset.theme = theme;
  $('#theme-btn').textContent = 'Theme: ' + theme[0].toUpperCase() + theme.slice(1);
}
function openImage() { $('#upload').click(); }
const graphView = createGraphView(state, { run, scheduleRun, select, connect, disconnect, remove, open: openImage, message });

function loadPreset(presetKey) {
  const preset = PRESETS[presetKey] || PRESETS.washer;
  currentPreset = presetKey in PRESETS ? presetKey : 'washer';
  ++fileRequest;
  source = preset.makeSource();
  sourceName = preset.sourceName;
  $('#preset').value = currentPreset;
  state.graph = preset.graph();
  nextId = Math.max(...state.graph.map(n => n.id)) + 1;
  state.selected = preset.selected;
  state.results.clear();
  showRaw = false;
  graphView.cancel();
  palette(false);
  graphView.render();
  autoLayout();
  run();
  display();
}

function listNodes() {
  const q = $('#search').value.trim().toLowerCase();
  library.replaceChildren();
  let group = '';
  for (const [type, spec] of Object.entries(tools)) {
    if (type === 'start' || !(spec.name + ' ' + spec.category).toLowerCase().includes(q)) continue;
    if (group !== spec.category) {
      group = spec.category;
      const label = document.createElement('div');
      label.className = 'mcat';
      label.textContent = group;
      library.append(label);
    }
    const button = document.createElement('button');
    button.className = 'mit';
    button.style.setProperty('--cat', spec.color);
    button.dataset.type = type;
    button.innerHTML = symbol(type) + '<span class="mit-body"><b>' + spec.name + '</b><small>' + spec.description + '</small></span>';
    button.onclick = () => add(type);
    library.append(button);
  }
  if (!library.children.length) library.textContent = 'No matching nodes.';
}

$('#brun').onclick = run;
$('#open').onclick = openImage;
$('#arrange').onclick = autoLayout;
$('#reset').onclick = () => loadPreset(currentPreset);
$('#preset').onchange = ev => loadPreset(ev.target.value);
$('#export-json').onclick = exportJson;
$('#theme-btn').onclick = cycleTheme;
$('#fit').onclick = fit;
$('#zoom-in').onclick = () => zoom(1.25);
$('#zoom-out').onclick = () => zoom(0.8);
$('#raw').onclick = () => { showRaw = true; display(); };
$('#output').onclick = () => { showRaw = false; display(); };
$('#palette-toggle').onclick = () => palette(document.body.classList.contains('no-side'));
$('#add').onclick = () => palette(true);
$('#close-palette').onclick = () => palette(false);
$('#search').oninput = listNodes;
$('#search').onkeydown = ev => { if (ev.key === 'Enter') library.querySelector('button')?.click(); };
$('#help').onclick = () => $('#guide').showModal();
$('#close-help').onclick = () => $('#guide').close();
$('#upload').onchange = async ev => {
  const file = ev.target.files[0];
  if (!file) return;
  ev.target.value = '';
  const req = ++fileRequest;
  try {
    const image = await readImage(file);
    if (req !== fileRequest) return;
    source = image;
    sourceName = file.name;
    run();
    display();
  } catch {
    if (req === fileRequest) message('Could not open the image. Choose a PNG, JPEG, WebP or BMP under 20 MB.', 'error');
  }
};
window.addEventListener('keydown', ev => {
  if ($('#guide').open) return;
  if (ev.key === 'Escape') { graphView.cancel(); palette(false); return; }
  if (ev.ctrlKey && ev.key === 'Enter') { ev.preventDefault(); run(); return; }
  if (ev.target.matches('input,textarea,select')) return;
  if (ev.key === 'Delete') { ev.preventDefault(); remove(state.selected); }
});
listNodes();
loadPreset('washer');
new ResizeObserver(() => fit()).observe($('#pane-code'));

function failed() {
  $('#brun').disabled = true;
  message('OpenCV could not start. Reload the page to retry.', 'error');
  $('#details').textContent = 'The browser could not load the OpenCV WebAssembly runtime.';
}
const script = document.createElement('script');
script.src = 'vendor/opencv.js';
script.onload = async () => {
  try {
    api = await window.cv;
    if (typeof api?.Mat !== 'function') throw new Error('OpenCV did not initialize.');
    $('#brun').disabled = false;
    run();
  } catch (error) {
    console.error('OpenCV initialization failed', error);
    failed();
  }
};
script.onerror = failed;
document.head.append(script);

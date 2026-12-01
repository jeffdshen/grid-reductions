import { EXAMPLES } from '../examples';
import { ImagePostProcessor } from '../postprocessor/imagePostProcessor';
import { SvgPostProcessor } from '../postprocessor/svgPostProcessor';
import { parseStringGrid } from '../parser/stringGridParser';
import { type GadgetSpec, type ReductionSpec, withNodeSymmetries } from '../reduction/spec';
import type { Grid } from '../types/grid';
import type { RunRequest, WorkerMessage } from './protocol';
import { PuzzlePlayer } from './puzzlePlayer';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const exampleSelect = $<HTMLSelectElement>('example');
const formulaInput = $<HTMLInputElement>('formula');
const seedInput = $<HTMLInputElement>('seed');
const iterationsInput = $<HTMLInputElement>('iterations');
const symmetriesSelect = $<HTMLSelectElement>('symmetries');
const layoutSelect = $<HTMLSelectElement>('layout');
const layoutFile = $<HTMLInputElement>('layoutFile');
const runButton = $<HTMLButtonElement>('run');
const downloadSvgButton = $<HTMLButtonElement>('downloadSvg');
const status = $<HTMLElement>('status');
const output = $<HTMLElement>('output');
const canvas = $<HTMLCanvasElement>('canvas');
const zoom = $<HTMLInputElement>('zoom');

const player = new PuzzlePlayer({
  canvas,
  canvasWrap: $('canvasWrap'),
  toggleButton: $<HTMLButtonElement>('playToggle'),
  playBar: $('playBar'),
  undoButton: $<HTMLButtonElement>('playUndo'),
  resetButton: $<HTMLButtonElement>('playReset'),
  highlightSatisfied: $<HTMLInputElement>('playHighlight'),
  nextErrorButton: $<HTMLButtonElement>('playNextError'),
  statusEl: $('playStatus'),
  helpEl: $('playHelp'),
});

const MAX_CANVAS_DIM = 8192;

const examplesUrl = new URL(import.meta.env.BASE_URL, window.location.href);
const specBaseUrl = (spec: ReductionSpec) => new URL(`${spec.base}/`, examplesUrl).href;

let worker: Worker | undefined;
let lastResult: { spec: ReductionSpec; name: string; layout: string; gridText: string; grid: Grid<string> } | undefined;
let logicalSize = { width: 0, height: 0 };

function isSvgFile(path: string): boolean {
  return /\.svg(?:$|[?#])/i.test(path);
}

function hasAllSvgImages(spec: ReductionSpec): boolean {
  if (spec.images === undefined) return false;
  const entries = Object.values(spec.images.images);
  return entries.length > 0 && entries.every((input) => 'file' in input && isSvgFile(input.file));
}

function currentSpec(): ReductionSpec {
  return EXAMPLES[Number(exampleSelect.value)];
}

function setStatus(text: string, isError = false): void {
  status.textContent = text;
  status.classList.toggle('error', isError);
}

function populateExample(): void {
  const spec = currentSpec();
  formulaInput.value = spec.formula;
  layoutSelect.length = 1;
  for (const l of spec.layouts ?? []) layoutSelect.add(new Option(l, l));
  layoutFile.value = '';
}

const imageCache = new Map<string, Promise<HTMLImageElement>>();
function loadImage(url: string): Promise<HTMLImageElement> {
  let p = imageCache.get(url);
  if (p === undefined) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Failed to load image ${url}`));
      img.src = url;
    });
    imageCache.set(url, p);
  }
  return p;
}

const textCache = new Map<string, Promise<string>>();
function loadText(url: string): Promise<string> {
  let p = textCache.get(url);
  if (p === undefined) {
    p = fetch(url).then(async (res) => {
      if (!res.ok) throw new Error(`Failed to fetch ${url} (${res.status})`);
      return res.text();
    });
    textCache.set(url, p);
  }
  return p;
}

async function render(spec: ReductionSpec, grid: Grid<string>): Promise<void> {
  const images = spec.images;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const vector = hasAllSvgImages(spec);
  downloadSvgButton.hidden = !vector;
  canvas.classList.toggle('vector', vector);
  if (images === undefined) {
    canvas.width = canvas.height = 0;
    logicalSize = { width: 0, height: 0 };
    player.clear();
    return;
  }
  const map = new Map<string, HTMLImageElement>();
  for (const [key, input] of Object.entries(images.images)) {
    if (!('file' in input)) throw new Error(`Only file images are supported (key ${key})`);
    map.set(key, await loadImage(new URL(input.file, specBaseUrl(spec)).href));
  }
  const processor = new ImagePostProcessor(map, images.sizeX, images.sizeY);
  const { width, height } = processor.getSize(grid);
  logicalSize = { width, height };
  // Oversample vector tiles on canvas so zooming up to 2x stays crisp within browser canvas limits.
  let scale = 1;
  if (vector && width > 0 && height > 0) {
    const desired = Math.max(2, Math.ceil(window.devicePixelRatio || 1));
    const maxFit = Math.floor(MAX_CANVAS_DIM / Math.max(width, height));
    scale = Math.max(1, Math.min(desired, maxFit));
  }
  canvas.width = width * scale;
  canvas.height = height * scale;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  processor.process(grid, ctx);
  applyZoom();
  player.load(spec, grid, map, images.sizeX, images.sizeY, scale);
}

function applyZoom(): void {
  const z = Number(zoom.value);
  canvas.style.width = `${logicalSize.width * z}px`;
  canvas.style.height = `${logicalSize.height * z}px`;
}

async function buildSvg(spec: ReductionSpec, grid: Grid<string>): Promise<string> {
  const images = spec.images;
  if (images === undefined) throw new Error('No images configured');
  const map = new Map<string, string>();
  for (const [key, input] of Object.entries(images.images)) {
    if (!('file' in input)) throw new Error(`Only file images are supported (key ${key})`);
    map.set(key, await loadText(new URL(input.file, specBaseUrl(spec)).href));
  }
  return new SvgPostProcessor(map, images.sizeX, images.sizeY).process(grid);
}

/** The input's value as a whole number; throws with the browser's message if the input is invalid. */
function wholeNumber(input: HTMLInputElement, label: string): number {
  if (!input.checkValidity()) throw new Error(`${label}: ${input.validationMessage}`);
  return Number(input.value);
}

function download(name: string, blob: Blob): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function run(): Promise<void> {
  const spec = currentSpec();
  let layout: string | undefined;
  const file = layoutFile.files?.[0];
  if (file !== undefined) layout = await file.text();
  else if (layoutSelect.value !== '') {
    const res = await fetch(new URL(layoutSelect.value, specBaseUrl(spec)));
    if (!res.ok) throw new Error(`Failed to fetch ${layoutSelect.value}`);
    layout = await res.text();
  }
  const symmetries = symmetriesSelect.value;
  const req: RunRequest = {
    spec:
      symmetries === 'spec'
        ? spec
        : withNodeSymmetries(spec, symmetries === 'none' ? undefined : (symmetries as GadgetSpec['symmetries'])),
    baseUrl: specBaseUrl(spec),
    formula: formulaInput.value,
    seed: wholeNumber(seedInput, 'Seed'),
    iterations: wholeNumber(iterationsInput, 'Iterations'),
    layout,
  };

  worker?.terminate();
  worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  runButton.textContent = 'Restart';
  setStatus('Starting…');
  const started = performance.now();
  worker.onmessage = async (e: MessageEvent<WorkerMessage>) => {
    const m = e.data;
    if (m.kind === 'progress') {
      setStatus(`${m.stage}${m.detail ? `: ${m.detail}` : ''}…`);
      return;
    }
    worker?.terminate();
    worker = undefined;
    runButton.textContent = 'Run';
    if (m.kind === 'error') {
      setStatus(`Error: ${m.message}`, true);
      return;
    }
    const total = ((performance.now() - started) / 1000).toFixed(1);
    const grid = parseStringGrid(m.grid);
    const timings = Object.entries(m.timings)
      .map(([k, v]) => `${k} ${v} ms`)
      .join(', ');
    const valid = m.errors.length === 0 ? 'valid' : `INVALID (${m.errors.length} errors):\n${m.errors.slice(0, 20).join('\n')}`;
    setStatus(
      `Grid ${grid.sizeX}×${grid.sizeY} from a ${m.layoutSize[0]}×${m.layoutSize[1]} layout, ` +
        `${m.gadgetCount} gadgets, ${valid}. ${total} s (${timings})`,
      m.errors.length > 0,
    );
    lastResult = { spec, name: spec.name.toLowerCase(), layout: m.layout, gridText: m.grid, grid };
    $('layoutText').textContent = m.layout;
    $('gridText').textContent = m.grid;
    output.hidden = false;
    try {
      await render(spec, grid);
    } catch (err) {
      setStatus(`${status.textContent}\nRender error: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  };
  worker.onerror = (e) => {
    setStatus(`Worker error: ${e.message}`, true);
    runButton.textContent = 'Run';
  };
  worker.postMessage(req);
}

EXAMPLES.forEach((spec, i) => exampleSelect.add(new Option(spec.name, String(i))));
exampleSelect.addEventListener('change', populateExample);
zoom.addEventListener('input', applyZoom);
$('controls').addEventListener('submit', (e) => {
  e.preventDefault();
  run().catch((err: unknown) => setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`, true));
});
downloadSvgButton.addEventListener('click', () => {
  if (!lastResult) return;
  const { spec, name, grid } = lastResult;
  buildSvg(spec, grid)
    .then((svg) => download(`${name}.svg`, new Blob([svg], { type: 'image/svg+xml' })))
    .catch((err: unknown) => setStatus(`SVG export error: ${err instanceof Error ? err.message : String(err)}`, true));
});
$('downloadPng').addEventListener('click', () => {
  canvas.toBlob((b) => b && lastResult && download(`${lastResult.name}.png`, b));
});
$('downloadGrid').addEventListener('click', () => {
  if (lastResult) download(`${lastResult.name}.txt`, new Blob([lastResult.gridText], { type: 'text/plain' }));
});
$('downloadLayout').addEventListener('click', () => {
  if (lastResult) download(`${lastResult.name}-layout.txt`, new Blob([lastResult.layout], { type: 'text/plain' }));
});
populateExample();

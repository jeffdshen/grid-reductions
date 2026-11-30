import { EXAMPLES } from '../examples';
import { ImagePostProcessor } from '../postprocessor/imagePostProcessor';
import { parseStringGrid } from '../parser/stringGridParser';
import { type GadgetSpec, type ReductionSpec, withNodeSymmetries } from '../reduction/spec';
import type { Grid } from '../types/grid';
import type { RunRequest, WorkerMessage } from './protocol';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const exampleSelect = $<HTMLSelectElement>('example');
const formulaInput = $<HTMLInputElement>('formula');
const seedInput = $<HTMLInputElement>('seed');
const iterationsInput = $<HTMLInputElement>('iterations');
const symmetriesSelect = $<HTMLSelectElement>('symmetries');
const layoutSelect = $<HTMLSelectElement>('layout');
const layoutFile = $<HTMLInputElement>('layoutFile');
const runButton = $<HTMLButtonElement>('run');
const status = $<HTMLElement>('status');
const output = $<HTMLElement>('output');
const canvas = $<HTMLCanvasElement>('canvas');
const zoom = $<HTMLInputElement>('zoom');

const examplesUrl = new URL(import.meta.env.BASE_URL, window.location.href);
const specBaseUrl = (spec: ReductionSpec) => new URL(`${spec.base}/`, examplesUrl).href;

let worker: Worker | undefined;
let lastResult: { name: string; layout: string; grid: string } | undefined;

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

async function render(spec: ReductionSpec, grid: Grid<string>): Promise<void> {
  const images = spec.images;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  if (images === undefined) {
    canvas.width = canvas.height = 0;
    return;
  }
  const map = new Map<string, HTMLImageElement>();
  for (const [key, input] of Object.entries(images.images)) {
    if (!('file' in input)) throw new Error(`Only file images are supported (key ${key})`);
    map.set(key, await loadImage(new URL(input.file, specBaseUrl(spec)).href));
  }
  const processor = new ImagePostProcessor(map, images.sizeX, images.sizeY);
  const { width, height } = processor.getSize(grid);
  canvas.width = width;
  canvas.height = height;
  processor.process(grid, ctx);
  applyZoom();
}

function applyZoom(): void {
  const z = Number(zoom.value);
  canvas.style.width = `${canvas.width * z}px`;
  canvas.style.height = `${canvas.height * z}px`;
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
    seed: Number(seedInput.value),
    iterations: Number(iterationsInput.value),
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
    lastResult = { name: spec.name.toLowerCase(), layout: m.layout, grid: m.grid };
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
$('downloadPng').addEventListener('click', () => {
  canvas.toBlob((b) => b && lastResult && download(`${lastResult.name}.png`, b));
});
$('downloadGrid').addEventListener('click', () => {
  if (lastResult) download(`${lastResult.name}.txt`, new Blob([lastResult.grid], { type: 'text/plain' }));
});
$('downloadLayout').addEventListener('click', () => {
  if (lastResult) download(`${lastResult.name}-layout.txt`, new Blob([lastResult.layout], { type: 'text/plain' }));
});
populateExample();

import { getPuzzleEngine, type CellAction, type CellCoord, type PuzzleEngine } from '../play';
import type { ReductionSpec } from '../reduction/spec';
import type { Grid } from '../types/grid';

export interface PuzzlePlayerElements {
  canvas: HTMLCanvasElement;
  canvasWrap: HTMLElement;
  toggleButton: HTMLButtonElement;
  playBar: HTMLElement;
  undoButton: HTMLButtonElement;
  resetButton: HTMLButtonElement;
  highlightSatisfied: HTMLInputElement;
  nextErrorButton: HTMLButtonElement;
  statusEl: HTMLElement;
  helpEl: HTMLElement;
}

interface LoadedBoard {
  engine: PuzzleEngine<unknown>;
  state: unknown;
  grid: Grid<string>;
  tileImages: ReadonlyMap<string, HTMLImageElement>;
  tileSizeX: number;
  tileSizeY: number;
  scale: number;
}

/**
 * Game-agnostic interactive canvas controller for playable reduction outputs.
 * Delegates all rule state to a `PuzzleEngine` and performs partial cell redraws on each action.
 */
export class PuzzlePlayer {
  private board: LoadedBoard | undefined;
  private active = false;
  private focusCell: CellCoord | undefined;
  private violationCursor = 0;

  constructor(private readonly els: PuzzlePlayerElements) {
    this.els.toggleButton.addEventListener('click', () => this.setActive(!this.active));
    this.els.undoButton.addEventListener('click', () => this.undo());
    this.els.resetButton.addEventListener('click', () => this.reset());
    this.els.highlightSatisfied.addEventListener('change', () => {
      if (this.active) this.redrawAll();
    });
    this.els.nextErrorButton.addEventListener('click', () => this.jumpToNextError());

    this.els.canvas.addEventListener('click', (e) => {
      if (!this.active) return;
      this.handlePointer(e, e.shiftKey ? 'secondary' : 'primary');
    });
    this.els.canvas.addEventListener('contextmenu', (e) => {
      if (!this.active) return;
      e.preventDefault();
      this.handlePointer(e, 'secondary');
    });
    window.addEventListener('keydown', (e) => {
      if (!this.active || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== 'z') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      this.undo();
    });
  }

  clear(): void {
    this.board = undefined;
    this.active = false;
    this.focusCell = undefined;
    this.violationCursor = 0;
    this.els.canvas.classList.remove('playable');
    this.els.playBar.hidden = true;
    this.els.toggleButton.hidden = true;
    this.els.toggleButton.textContent = 'Play';
    this.els.toggleButton.setAttribute('aria-pressed', 'false');
  }

  /** Attaches a newly rendered board (or hides play controls if the spec has no engine). */
  load(
    spec: ReductionSpec,
    grid: Grid<string>,
    tileImages: ReadonlyMap<string, HTMLImageElement>,
    tileSizeX: number,
    tileSizeY: number,
    scale: number,
  ): void {
    this.clear();
    const engine = getPuzzleEngine(spec);
    if (engine === undefined) return;

    this.board = {
      engine,
      state: engine.init(grid),
      grid,
      tileImages,
      tileSizeX,
      tileSizeY,
      scale,
    };
    this.els.toggleButton.hidden = false;
    this.els.helpEl.textContent = engine.helpText;
    this.syncHud();
  }

  setActive(active: boolean): void {
    if (!this.board || this.active === active) return;
    this.active = active;
    this.focusCell = undefined;
    this.els.canvas.classList.toggle('playable', active);
    this.els.playBar.hidden = !active;
    this.els.toggleButton.textContent = active ? 'Exit Play' : 'Play';
    this.els.toggleButton.setAttribute('aria-pressed', String(active));
    if (active) {
      this.redrawAll();
      this.syncHud();
    } else {
      this.redrawCleanBase();
    }
  }

  private handlePointer(e: MouseEvent, action: CellAction): void {
    if (!this.board) return;
    const rect = this.els.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * this.board.grid.sizeX);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * this.board.grid.sizeY);
    const prevFocus = this.clearFocus();
    const res = this.board.engine.act(this.board.state, x, y, action);
    if (!res.changed) {
      if (prevFocus) this.drawCells([prevFocus]);
      return;
    }
    this.board.state = res.state;
    this.drawCells(prevFocus ? [...res.dirty, prevFocus] : res.dirty);
    this.syncHud();
  }

  private undo(): void {
    if (!this.board) return;
    const prevFocus = this.clearFocus();
    const res = this.board.engine.undo(this.board.state);
    if (!res.changed) {
      if (prevFocus) this.drawCells([prevFocus]);
      return;
    }
    this.board.state = res.state;
    this.drawCells(prevFocus ? [...res.dirty, prevFocus] : res.dirty);
    this.syncHud();
  }

  private reset(): void {
    if (!this.board) return;
    const prevFocus = this.clearFocus();
    const res = this.board.engine.reset(this.board.state);
    if (!res.changed) {
      if (prevFocus) this.drawCells([prevFocus]);
      return;
    }
    this.board.state = res.state;
    this.drawCells(prevFocus ? [...res.dirty, prevFocus] : res.dirty);
    this.syncHud();
  }

  private jumpToNextError(): void {
    if (!this.board) return;
    const violations = this.board.engine.getViolations(this.board.state);
    if (violations.length === 0) return;
    const target = violations[this.violationCursor % violations.length];
    this.violationCursor = (this.violationCursor + 1) % violations.length;
    const prevFocus = this.focusCell;
    this.focusCell = target;
    this.drawCells(prevFocus ? [prevFocus, target] : [target]);

    const wrap = this.els.canvasWrap;
    const rect = this.els.canvas.getBoundingClientRect();
    const cellW = rect.width / this.board.grid.sizeX;
    const cellH = rect.height / this.board.grid.sizeY;
    wrap.scrollTo({
      left: Math.max(0, (target.x + 0.5) * cellW - wrap.clientWidth / 2),
      top: Math.max(0, (target.y + 0.5) * cellH - wrap.clientHeight / 2),
      behavior: 'smooth',
    });
  }

  private clearFocus(): CellCoord | undefined {
    const prev = this.focusCell;
    this.focusCell = undefined;
    return prev;
  }

  private syncHud(): void {
    if (!this.board) return;
    const status = this.board.engine.getStatus(this.board.state);
    this.els.statusEl.textContent = status.summary;
    this.els.statusEl.classList.toggle('solved', status.solved);
    this.els.statusEl.classList.toggle('conflict', !status.solved && status.violations > 0);
    this.els.undoButton.disabled = !this.board.engine.canUndo(this.board.state);
    this.els.resetButton.disabled = !this.board.engine.canUndo(this.board.state) && status.remaining === status.totalInteractive;
    this.els.nextErrorButton.disabled = status.violations === 0;
  }

  private redrawCleanBase(): void {
    if (!this.board) return;
    const ctx = this.els.canvas.getContext('2d');
    if (!ctx) return;
    const { grid, tileImages, tileSizeX, tileSizeY, scale } = this.board;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    for (let x = 0; x < grid.sizeX; x++) {
      for (let y = 0; y < grid.sizeY; y++) {
        const img = tileImages.get(grid.getCellXY(x, y));
        if (img) ctx.drawImage(img, x * tileSizeX, y * tileSizeY, tileSizeX, tileSizeY);
      }
    }
  }

  private redrawAll(): void {
    if (!this.board) return;
    const coords: CellCoord[] = [];
    for (let y = 0; y < this.board.grid.sizeY; y++) {
      for (let x = 0; x < this.board.grid.sizeX; x++) {
        coords.push({ x, y });
      }
    }
    this.drawCells(coords);
  }

  private drawCells(coords: readonly CellCoord[]): void {
    if (!this.board || coords.length === 0) return;
    const ctx = this.els.canvas.getContext('2d');
    if (!ctx) return;
    const { engine, state, grid, tileImages, tileSizeX, tileSizeY, scale } = this.board;
    const showSatisfied = this.els.highlightSatisfied.checked;

    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    for (const { x, y } of coords) {
      const dx = x * tileSizeX;
      const dy = y * tileSizeY;
      const view = engine.getCellView(state, x, y);

      if (view.mark === 'safe') {
        // Distinct flat recessed safe tile with subtle checkmark so it stands apart from gray '0' and raised '.'.
        ctx.fillStyle = '#e7f5eb';
        ctx.fillRect(dx, dy, tileSizeX, tileSizeY);
        ctx.strokeStyle = '#92c09d';
        ctx.lineWidth = 1;
        ctx.strokeRect(dx + 0.5, dy + 0.5, tileSizeX - 1, tileSizeY - 1);
        ctx.beginPath();
        ctx.moveTo(dx + tileSizeX * 0.27, dy + tileSizeY * 0.53);
        ctx.lineTo(dx + tileSizeX * 0.44, dy + tileSizeY * 0.70);
        ctx.lineTo(dx + tileSizeX * 0.74, dy + tileSizeY * 0.33);
        ctx.strokeStyle = '#2b7a3d';
        ctx.lineWidth = 1.75;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();
      } else if (view.mark === 'bulb') {
        ctx.fillStyle = view.conflict ? '#fecaca' : '#fde68a';
        ctx.fillRect(dx, dy, tileSizeX, tileSizeY);
        ctx.strokeStyle = view.conflict ? '#dc2626' : '#d6b45a';
        ctx.lineWidth = view.conflict ? 1.5 : 1;
        ctx.strokeRect(
          dx + (view.conflict ? 0.75 : 0.5),
          dy + (view.conflict ? 0.75 : 0.5),
          tileSizeX - (view.conflict ? 1.5 : 1),
          tileSizeY - (view.conflict ? 1.5 : 1),
        );
        const cx = dx + tileSizeX / 2;
        const cy = dy + tileSizeY / 2;
        const r = Math.min(tileSizeX, tileSizeY) * 0.3;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fillStyle = view.conflict ? '#ef4444' : '#f59e0b';
        ctx.fill();
        ctx.strokeStyle = view.conflict ? '#991b1b' : '#b45309';
        ctx.lineWidth = 1.25;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx - r * 0.32, cy - r * 0.32, r * 0.25, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.fill();
      } else {
        if (view.lit) {
          ctx.fillStyle = '#fef3c7';
          ctx.fillRect(dx, dy, tileSizeX, tileSizeY);
          ctx.strokeStyle = '#d8cb9a';
          ctx.lineWidth = 1;
          ctx.strokeRect(dx + 0.5, dy + 0.5, tileSizeX - 1, tileSizeY - 1);
        } else {
          const key = view.tileKey ?? grid.getCellXY(x, y);
          const img = tileImages.get(key);
          if (img) ctx.drawImage(img, dx, dy, tileSizeX, tileSizeY);
        }
        if (view.mark === 'mine') {
          // Blue accent frame distinguishes player-placed flags from locked gadget 'F' cells.
          ctx.fillStyle = 'rgba(37, 99, 235, 0.14)';
          ctx.fillRect(dx, dy, tileSizeX, tileSizeY);
          ctx.strokeStyle = '#2563eb';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(dx + 0.75, dy + 0.75, tileSizeX - 1.5, tileSizeY - 1.5);
        } else if (view.mark === 'blocked') {
          const cx = dx + tileSizeX / 2;
          const cy = dy + tileSizeY / 2;
          const arm = Math.min(tileSizeX, tileSizeY) * 0.18;
          ctx.beginPath();
          ctx.moveTo(cx - arm, cy - arm);
          ctx.lineTo(cx + arm, cy + arm);
          ctx.moveTo(cx + arm, cy - arm);
          ctx.lineTo(cx - arm, cy + arm);
          ctx.strokeStyle = '#64748b';
          ctx.lineWidth = 1.5;
          ctx.lineCap = 'round';
          ctx.stroke();
        }
      }

      if (view.clue === 'violated') {
        ctx.fillStyle = 'rgba(220, 38, 38, 0.30)';
        ctx.fillRect(dx, dy, tileSizeX, tileSizeY);
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(dx + 0.75, dy + 0.75, tileSizeX - 1.5, tileSizeY - 1.5);
      } else if (view.clue === 'ok' && showSatisfied) {
        ctx.fillStyle = 'rgba(22, 163, 74, 0.28)';
        ctx.fillRect(dx, dy, tileSizeX, tileSizeY);
        ctx.strokeStyle = 'rgba(34, 197, 94, 0.65)';
        ctx.lineWidth = 1;
        ctx.strokeRect(dx + 0.5, dy + 0.5, tileSizeX - 1, tileSizeY - 1);
      }

      if (this.focusCell && this.focusCell.x === x && this.focusCell.y === y) {
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2;
        ctx.strokeRect(dx + 1, dy + 1, tileSizeX - 2, tileSizeY - 2);
      }
    }
  }
}

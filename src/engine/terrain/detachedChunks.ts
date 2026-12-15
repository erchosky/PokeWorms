import {
  TERRAIN_AIR,
  TERRAIN_EARTH,
  TERRAIN_ROCK,
  COARSE_CELL,
  DetachedChunkDescriptor,
  DirtyRect,
} from './terrainMaskShared';
import type { TerrainMask } from '../TerrainMask';

/**
 * Marks which coarse 8x8 cells hold terrain (sampled every other pixel) and which hold cavern-roof
 * bedrock. Kept as its own small function so V8 optimises the hot loop early: inlined in the big
 * extractor, the first full-map pass of each match ran unoptimised and cost 5-10 ms of server tick.
 * A cell stops sampling as soon as its answer can no longer change (same result as a full scan).
 */
function classifyCoarseCells(
  maskGrid: TerrainMask,
  bedrock: Uint8Array,
  rMin: number,
  rMax: number,
  cMin: number,
  cMax: number,
): void {
  const cols = maskGrid.coarseCols;
  const solid = maskGrid.coarseSolid;
  const w = maskGrid.width;
  const h = maskGrid.height;
  const data = maskGrid.data;
  for (let r = rMin; r <= rMax; r++) {
    const py0 = r * COARSE_CELL;
    const pyEnd = Math.min(h, py0 + COARSE_CELL);
    const isCavernBedrockRow = py0 < 24;
    const rOff = r * cols;
    for (let c = cMin; c <= cMax; c++) {
      const px0 = c * COARSE_CELL;
      const pxEnd = Math.min(w, px0 + COARSE_CELL);
      let hasSolid = 0;
      let hasBedrock = 0;
      scan: for (let py = py0; py < pyEnd; py += 2) {
        const rowOff = py * w;
        for (let px = px0; px < pxEnd; px += 2) {
          const m = data[rowOff + px];
          if (m === TERRAIN_AIR) continue;
          hasSolid = 1;
          if (!isCavernBedrockRow) break scan;
          if (m === TERRAIN_ROCK) {
            hasBedrock = 1;
            break scan;
          }
        }
      }
      solid[rOff + c] = hasSolid;
      bedrock[rOff + c] = hasBedrock;
    }
  }
}

function ensureBedrock(maskGrid: TerrainMask): Uint8Array {
  const totalCells = maskGrid.coarseCols * maskGrid.coarseRows;
  if (!maskGrid.coarseBedrock || maskGrid.coarseBedrock.length !== totalCells) {
    maskGrid.coarseBedrock = new Uint8Array(totalCells);
  }
  return maskGrid.coarseBedrock;
}

/**
 * Classifies every coarse cell now, exactly as the first extraction of a match would, so that
 * first blast only refreshes its dirty rect instead of scanning the whole map (3.5-5.6 ms cold on
 * an M5, about four times that on a phone). Call it once the terrain is fully built: from then on
 * every write has to go through the tracked TerrainMask methods, which all of them already do.
 */
export function primeCoarseCells(maskGrid: TerrainMask): void {
  const bedrock = ensureBedrock(maskGrid);
  classifyCoarseCells(maskGrid, bedrock, 0, maskGrid.coarseRows - 1, 0, maskGrid.coarseCols - 1);
  maskGrid.coarseSolidInitialized = true;
  maskGrid.dirtyMinC = 0;
  maskGrid.dirtyMaxC = -1;
  maskGrid.dirtyMinR = 0;
  maskGrid.dirtyMaxR = -1;
}

export function extractDetachedChunks(
  maskGrid: TerrainMask,
  cx: number,
  cy: number,
  blastRadius: number,
  maxCellsPerChunk: number = 320,
  maxChunks: number = 8,
): DetachedChunkDescriptor[] {
  const cols = maskGrid.coarseCols;
  const rows = maskGrid.coarseRows;
  const totalCells = cols * rows;
  const solid = maskGrid.coarseSolid;
  const visited = maskGrid.coarseVisited;
  const queue = maskGrid.coarseQueue;
  const compCells = maskGrid.coarseComp;
  const anchors = maskGrid.anchorCells;
  const bedrock = ensureBedrock(maskGrid);

  visited.fill(0);

  const w = maskGrid.width;
  const h = maskGrid.height;
  const data = maskGrid.data;
  let qHead = 0;
  let qTail = 0;

  // 1) Classify coarse 8x8 cells: full pass once, then refresh the EXACT union of all dirty rects
  //    since the last check PLUS the caller's blast ROI (100% equivalent to full rescan!).
  let rMin = 0;
  let rMax = rows - 1;
  let cMin = 0;
  let cMax = cols - 1;
  let hasCellsToRefresh = true;

  if (!maskGrid.coarseSolidInitialized) {
    solid.fill(0);
    bedrock.fill(0);
    maskGrid.coarseSolidInitialized = true;
  } else {
    let minC = maskGrid.dirtyMaxC >= 0 ? maskGrid.dirtyMinC : cols;
    let maxC = maskGrid.dirtyMaxC >= 0 ? maskGrid.dirtyMaxC : -1;
    let minR = maskGrid.dirtyMaxR >= 0 ? maskGrid.dirtyMinR : rows;
    let maxR = maskGrid.dirtyMaxR >= 0 ? maskGrid.dirtyMaxR : -1;

    if (
      Number.isFinite(cx) &&
      Number.isFinite(cy) &&
      Number.isFinite(blastRadius) &&
      blastRadius > 0
    ) {
      const pad = Math.ceil(blastRadius) + COARSE_CELL * 3;
      const bcMin = Math.max(0, Math.floor((cx - pad) / COARSE_CELL));
      const bcMax = Math.min(cols - 1, Math.floor((cx + pad) / COARSE_CELL));
      const brMin = Math.max(0, Math.floor((cy - pad) / COARSE_CELL));
      const brMax = Math.min(rows - 1, Math.floor((cy + pad) / COARSE_CELL));
      if (bcMin < minC) minC = bcMin;
      if (bcMax > maxC) maxC = bcMax;
      if (brMin < minR) minR = brMin;
      if (brMax > maxR) maxR = brMax;
    }

    if (minC <= maxC && minR <= maxR) {
      cMin = minC;
      cMax = maxC;
      rMin = minR;
      rMax = maxR;
    } else {
      hasCellsToRefresh = false;
    }
  }
  maskGrid.dirtyMinC = 0;
  maskGrid.dirtyMaxC = -1;
  maskGrid.dirtyMinR = 0;
  maskGrid.dirtyMaxR = -1;

  if (hasCellsToRefresh) {
    classifyCoarseCells(maskGrid, bedrock, rMin, rMax, cMin, cMax);
  }

  // Seed BFS queue from all solid anchored cells (ground row, cavern roof bedrock, or custom island anchors)
  const groundStartRow = Math.max(0, Math.floor((h - 10) / COARSE_CELL));
  for (let r = 0; r < rows; r++) {
    const rOff = r * cols;
    const isGroundRow = r >= groundStartRow;
    for (let c = 0; c < cols; c++) {
      const cIdx = rOff + c;
      if (solid[cIdx] === 0) continue;
      if (isGroundRow || bedrock[cIdx] === 1 || (maskGrid.hasCustomAnchors && anchors[cIdx] === 1)) {
        visited[cIdx] = 1;
        queue[qTail++] = cIdx;
      }
    }
  }

  // 2) BFS from true anchors across the entire map
  while (qHead < qTail) {
    const curr = queue[qHead++];
    const cr = (curr / cols) | 0;
    const cc = curr - cr * cols;
    if (cc > 0) {
      const n = curr - 1;
      if (solid[n] && !visited[n]) {
        visited[n] = 1;
        queue[qTail++] = n;
      }
    }
    if (cc + 1 < cols) {
      const n = curr + 1;
      if (solid[n] && !visited[n]) {
        visited[n] = 1;
        queue[qTail++] = n;
      }
    }
    if (cr > 0) {
      const n = curr - cols;
      if (solid[n] && !visited[n]) {
        visited[n] = 1;
        queue[qTail++] = n;
      }
    }
    if (cr + 1 < rows) {
      const n = curr + cols;
      if (solid[n] && !visited[n]) {
        visited[n] = 1;
        queue[qTail++] = n;
      }
    }
  }

  // 3) Collect unvisited (detached) components. Crumbs too small to fall are erased in place;
  //    their bounds are reported in maskGrid.lastVaporizedRect so the visuals can be repainted.
  const chunks: DetachedChunkDescriptor[] = [];
  let vMinX = w;
  let vMinY = h;
  let vMaxX = -1;
  let vMaxY = -1;
  const markVaporized = (x0: number, y0: number, x1: number, y1: number) => {
    if (x0 < vMinX) vMinX = x0;
    if (y0 < vMinY) vMinY = y0;
    if (x1 > vMaxX) vMaxX = x1;
    if (y1 > vMaxY) vMaxY = y1;
  };
  for (let i = 0; i < totalCells && chunks.length < maxChunks; i++) {
    if (!solid[i] || visited[i]) continue;

    let compLen = 0;
    qHead = 0;
    qTail = 0;
    visited[i] = 1;
    queue[qTail++] = i;

    let minC = cols;
    let maxC = 0;
    let minR = rows;
    let maxR = 0;

    while (qHead < qTail) {
      const curr = queue[qHead++];
      compCells[compLen++] = curr;
      const cr = (curr / cols) | 0;
      const cc = curr - cr * cols;
      if (cc < minC) minC = cc;
      if (cc > maxC) maxC = cc;
      if (cr < minR) minR = cr;
      if (cr > maxR) maxR = cr;

      if (cc > 0) {
        const n = curr - 1;
        if (solid[n] && !visited[n]) {
          visited[n] = 1;
          queue[qTail++] = n;
        }
      }
      if (cc + 1 < cols) {
        const n = curr + 1;
        if (solid[n] && !visited[n]) {
          visited[n] = 1;
          queue[qTail++] = n;
        }
      }
      if (cr > 0) {
        const n = curr - cols;
        if (solid[n] && !visited[n]) {
          visited[n] = 1;
          queue[qTail++] = n;
        }
      }
      if (cr + 1 < rows) {
        const n = curr + cols;
        if (solid[n] && !visited[n]) {
          visited[n] = 1;
          queue[qTail++] = n;
        }
      }
    }

    if (compLen > maxCellsPerChunk) continue;

    const chunkMinX = minC * COARSE_CELL;
    const chunkMinY = minR * COARSE_CELL;
    const chunkW = Math.min(w - chunkMinX, (maxC - minC + 1) * COARSE_CELL);
    const chunkH = Math.min(h - chunkMinY, (maxR - minR + 1) * COARSE_CELL);

    // Vaporize tiny crumbs (< 2 cells) cleanly so no stray floating pixel dust remains!
    if (compLen < 2) {
      markVaporized(chunkMinX, chunkMinY, chunkMinX + chunkW, chunkMinY + chunkH);
      for (let k = 0; k < compLen; k++) {
        const cell = compCells[k];
        const cr = (cell / cols) | 0;
        const cc = cell - cr * cols;
        solid[cell] = 0;
        bedrock[cell] = 0;
        const py0 = cr * COARSE_CELL;
        const px0 = cc * COARSE_CELL;
        for (let dy = 0; dy < COARSE_CELL && py0 + dy < h; dy++) {
          const rowOff = (py0 + dy) * w + px0;
          for (let dx = 0; dx < COARSE_CELL && px0 + dx < w; dx++) {
            const m = data[rowOff + dx];
            if (m !== TERRAIN_AIR && m !== TERRAIN_ROCK) {
              data[rowOff + dx] = TERRAIN_AIR;
            }
          }
        }
      }
      continue;
    }

    const pixels = new Uint8Array(chunkW * chunkH);
    const counts = maskGrid.matCounts;
    counts.fill(0);
    let pixelCount = 0;

    for (let k = 0; k < compLen; k++) {
      const cell = compCells[k];
      solid[cell] = 0;
      bedrock[cell] = 0;
      const cr = (cell / cols) | 0;
      const cc = cell - cr * cols;
      const py0 = cr * COARSE_CELL;
      const px0 = cc * COARSE_CELL;
      for (let dy = 0; dy < COARSE_CELL && py0 + dy < h; dy++) {
        const wy = py0 + dy;
        const ly = wy - chunkMinY;
        if (ly < 0 || ly >= chunkH) continue;
        const worldRow = wy * w;
        const localRow = ly * chunkW;
        for (let dx = 0; dx < COARSE_CELL && px0 + dx < w; dx++) {
          const wx = px0 + dx;
          const lx = wx - chunkMinX;
          if (lx < 0 || lx >= chunkW) continue;
          const m = data[worldRow + wx];
          if (m !== TERRAIN_AIR && m !== TERRAIN_ROCK) {
            pixels[localRow + lx] = m;
            data[worldRow + wx] = TERRAIN_AIR;
            pixelCount++;
            if (m < counts.length) counts[m]++;
          }
        }
      }
    }

    if (pixelCount < 32) {
      markVaporized(chunkMinX, chunkMinY, chunkMinX + chunkW, chunkMinY + chunkH);
      continue;
    }

    let dominantMaterial = TERRAIN_EARTH;
    let best = 0;
    for (let m = 1; m < counts.length; m++) {
      if (counts[m] > best) {
        best = counts[m];
        dominantMaterial = m;
      }
    }

    chunks.push({
      minX: chunkMinX,
      minY: chunkMinY,
      width: chunkW,
      height: chunkH,
      pixelCount,
      dominantMaterial,
      pixels,
    });
  }

  const vaporized: DirtyRect | null =
    vMaxX >= 0 ? { minX: vMinX, minY: vMinY, maxX: vMaxX, maxY: vMaxY } : null;
  maskGrid.lastVaporizedRect = vaporized;
  return chunks;
}

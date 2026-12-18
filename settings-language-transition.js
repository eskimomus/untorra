import { loadAlienGlyphAtlas } from './renders/ending-a-prototype/alien-text.js?v=11';

let atlasPromise;
const PHASE_DURATION = 700;
const FRAME_MS = 50;

export function glyphCells({ data, width, height }) {
  const cells = [];
  let cell = null;
  for (let horizontal = 0; horizontal < width; horizontal++) {
    let top = height, bottom = 0;
    for (let vertical = 0; vertical < height; vertical++) {
      if (data[(vertical * width + horizontal) * 4 + 3] < 32) continue;
      top = Math.min(top, vertical);
      bottom = Math.max(bottom, vertical + 1);
    }
    if (bottom > top) {
      cell ??= { left: horizontal, right: horizontal, top, bottom };
      cell.right = horizontal + 1;
      cell.top = Math.min(cell.top, top);
      cell.bottom = Math.max(cell.bottom, bottom);
    } else if (cell) {
      cells.push(cell);
      cell = null;
    }
  }
  if (cell) cells.push(cell);
  return cells;
}

export function revealSchedule(cells, random = Math.random) {
  return cells.map(cell => ({ ...cell, reveal: 0.2 + random() * 0.75 }));
}

export function isAlien(cell, progress, phase) {
  return phase === 'encode' ? progress >= cell.reveal : progress < cell.reveal;
}

function snapshot(image) {
  const bitmap = document.createElement('canvas');
  bitmap.width = image.naturalWidth;
  bitmap.height = image.naturalHeight;
  const context = bitmap.getContext('2d');
  context.drawImage(image, 0, 0);
  return { bitmap, cells: revealSchedule(glyphCells(context.getImageData(0, 0, bitmap.width, bitmap.height))) };
}

function position({ image, canvas }) {
  const bounds = image.getBoundingClientRect();
  const parent = image.parentElement;
  const origin = parent.getBoundingClientRect();
  Object.assign(canvas.style, {
    left: `${bounds.left - origin.left - parent.clientLeft + parent.scrollLeft}px`,
    top: `${bounds.top - origin.top - parent.clientTop + parent.scrollTop}px`,
    width: `${bounds.width}px`, height: `${bounds.height}px`,
    filter: getComputedStyle(image).filter,
  });
}

function draw(entry, atlas, progress, revision, phase) {
  const { canvas, bitmap, cells, image } = entry;
  position(entry);
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, canvas.width, canvas.height);
  for (const [index, cell] of cells.entries()) {
    const width = cell.right - cell.left, height = cell.bottom - cell.top;
    if (!isAlien(cell, progress, phase)) {
      context.drawImage(bitmap, cell.left, cell.top, width, height, cell.left, cell.top, width, height);
    } else {
      atlas.drawWord(context, image.alt, { size: bitmap.height, glyphs: [{
        horizontal: cell.left, vertical: cell.bottom, advance: width, end: index + 1, color: '#ffffff',
        ink: { left: 0, width, ascent: height, descent: 0 },
      }] }, { visible: Infinity, revision, settings: { alienColor: '#fff2e9' } });
    }
  }
}

function animate(entries, atlas, container, phase) {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    let lastRevision = -1;
    const frame = now => {
      try {
        if (container.classList.contains('hidden') || !container.isConnected) {
          resolve();
          return;
        }
        const progress = Math.min(1, (now - start) / PHASE_DURATION);
        const revision = Math.floor((now - start) / FRAME_MS);
        if (revision !== lastRevision || progress === 1) {
          entries.forEach(entry => draw(entry, atlas, progress, revision, phase));
          lastRevision = revision;
        }
        if (progress === 1) resolve();
        else requestAnimationFrame(frame);
      } catch (error) {
        reject(error);
      }
    };
    requestAnimationFrame(frame);
  });
}

export async function scrambleLanguage(container, change) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || container.classList.contains('hidden')) {
    await change();
    return;
  }
  atlasPromise ??= loadAlienGlyphAtlas();
  const atlas = await atlasPromise;
  const entries = [];
  try {
    for (const image of container.querySelectorAll('.menu-img')) {
      const initial = snapshot(image);
      const canvas = document.createElement('canvas');
      canvas.className = 'settings-text-scramble';
      canvas.setAttribute('aria-hidden', 'true');
      canvas.width = initial.bitmap.width;
      canvas.height = initial.bitmap.height;
      canvas.getContext('2d').drawImage(initial.bitmap, 0, 0);
      image.parentElement.append(canvas);
      const entry = { image, canvas, ...initial };
      entries.push(entry);
      position(entry);
    }
    container.classList.add('settings-language-scrambling');
    await animate(entries, atlas, container, 'encode');
    await change();
    for (const entry of entries) {
      Object.assign(entry, snapshot(entry.image));
      entry.canvas.width = entry.bitmap.width;
      entry.canvas.height = entry.bitmap.height;
      draw(entry, atlas, 0, 0, 'decode');
    }
    await animate(entries, atlas, container, 'decode');
  } finally {
    entries.forEach(({ canvas }) => canvas.remove());
    container.classList.remove('settings-language-scrambling');
  }
}

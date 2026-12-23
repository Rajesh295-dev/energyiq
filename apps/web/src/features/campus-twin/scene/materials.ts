import * as THREE from 'three';

/**
 * Shared restrained architectural material palette and procedural CanvasTexture helpers.
 * Zero external image/font downloads; caller disposes created CanvasTextures on unmount.
 */
export const ARCHITECTURAL_COLORS = {
  limestone: '#ddd4c4',
  limestoneDark: '#bdb29f',
  brick: '#995542',
  brickDark: '#7a4031',
  concrete: '#b9bec2',
  concreteDark: '#8b9196',
  darkSteel: '#2d353d',
  aluminum: '#adb6be',
  cedar: '#8b623f',
  bronze: '#614f38',
  asphalt: '#3b4046',
  roadStripe: '#d9d8cf',
  paverWarm: '#cfc4b2',
  paverDark: '#9e9588',
  grassBase: '#5d7a52',
  grassDark: '#4f6945',
  soil: '#5a4938',
  bark: '#5c4636',
  leafLight: '#5a7f4e',
  leafMid: '#486c3f',
  leafDeep: '#3a5733',
  glassDay: '#35546e',
  glassNightOff: '#14202e',
  solarCell: '#162d4f',
  solarFrame: '#bcc6cf',
  warmLamp: '#ffd89b',
  warmWindow: '#ffe1a8',
  selectionAccent: '#0d8a70',
} as const;

export function createSeasonalLawnTexture(
  baseHex: string,
  patchAHex: string,
  patchBHex: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 512, 512);
    // Soft feather-edged radial patches for natural turf richness / dormant winter olive-beige blend
    let seed = 4219;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const hexToRgba = (hex: string, alpha: number) => {
      const n = parseInt(hex.replace('#', ''), 16);
      return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
    };
    for (let i = 0; i < 42; i += 1) {
      const cx = rand() * 512;
      const cy = rand() * 512;
      const r = 46 + rand() * 88;
      const tint = i % 2 === 0 ? patchAHex : patchBHex;
      const grad = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
      grad.addColorStop(0, hexToRgba(tint, 0.28));
      grad.addColorStop(0.55, hexToRgba(tint, 0.11));
      grad.addColorStop(1, hexToRgba(tint, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Fine turf grain speckle without grazing-angle moire banding
    for (let i = 0; i < 5200; i += 1) {
      const x = Math.floor(rand() * 512);
      const y = Math.floor(rand() * 512);
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,248,220,0.065)' : 'rgba(22,30,18,0.07)';
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createGrassTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = ARCHITECTURAL_COLORS.grassBase;
    ctx.fillRect(0, 0, 512, 512);
    // Ultra-subtle turf variation (no grazing-angle moire banding)
    for (let i = 0; i < 6; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.008)' : 'rgba(20, 40, 20, 0.01)';
      ctx.fillRect(i * 85, 0, 85, 512);
    }
    // Deterministic fine turf speckle
    let seed = 4219;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 4500; i += 1) {
      const x = Math.floor(rand() * 512);
      const y = Math.floor(rand() * 512);
      ctx.fillStyle = rand() > 0.5 ? 'rgba(220,235,195,0.06)' : 'rgba(25,45,25,0.07)';
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createSignTexture(
  title: string,
  subtitle: string,
  options?: { bg?: string; fg?: string; accent?: string; width?: number; height?: number; crest?: boolean },
): THREE.CanvasTexture {
  const width = options?.width ?? 1024;
  const height = options?.height ?? 220;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = options?.bg ?? '#242c33';
    ctx.fillRect(0, 0, width, height);

    // Subtle brass framing line
    const accent = options?.accent ?? '#d1b075';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.strokeRect(12, 12, width - 24, height - 24);

    let textOffsetX = width / 2;
    if (options?.crest) {
      // Minimal geometric university emblem (fictional energy shield + solar rays)
      const cx = 104;
      const cy = height / 2;
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.fillStyle = 'rgba(209, 176, 117, 0.16)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 46);
      ctx.lineTo(cx + 36, cy - 28);
      ctx.lineTo(cx + 30, cy + 18);
      ctx.lineTo(cx, cy + 44);
      ctx.lineTo(cx - 30, cy + 18);
      ctx.lineTo(cx - 36, cy - 28);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy - 4, 14, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.restore();
      textOffsetX = width / 2 + 44;
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = options?.fg ?? '#f5efe2';
    ctx.font = `700 ${subtitle ? 64 : 54}px Georgia, "Times New Roman", serif`;
    ctx.fillText(title, textOffsetX, subtitle ? height * 0.44 : height * 0.52);

    if (subtitle) {
      ctx.fillStyle = accent;
      ctx.font = '600 26px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(subtitle, textOffsetX, height * 0.75);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createSolarPanelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#132847';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = 'rgba(178, 206, 236, 0.32)';
    ctx.lineWidth = 2;
    for (let x = 0; x <= 256; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 128);
      ctx.stroke();
    }
    for (let y = 0; y <= 128; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    ctx.strokeStyle = '#c4cdd6';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 250, 122);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createBrickTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#7b6c5f'; // mortar
    ctx.fillRect(0, 0, 256, 256);
    const rows = 16;
    const cols = 4;
    const rh = 256 / rows;
    const cw = 256 / cols;
    let seed = 8831;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const palette = ['#965341', '#8e4c3b', '#a05d49', '#864838'];
    for (let r = 0; r < rows; r += 1) {
      const offset = r % 2 === 0 ? 0 : cw / 2;
      for (let c = -1; c <= cols; c += 1) {
        ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
        ctx.fillRect(c * cw + offset + 1.5, r * rh + 1.5, cw - 3, rh - 3);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createClockFaceTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    const r = 114;

    ctx.fillStyle = '#fbf7ec';
    ctx.beginPath();
    ctx.arc(cx, cy, 126, 0, Math.PI * 2);
    ctx.fill();

    // Subtle inner vintage dial ring
    ctx.strokeStyle = '#6c5a3f';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(42, 36, 29, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 24, 0, Math.PI * 2);
    ctx.stroke();

    // 12 crisp classical hour markers (bold cardinal ticks at 12, 3, 6, 9)
    for (let h = 0; h < 12; h += 1) {
      const a = (h / 12) * Math.PI * 2 - Math.PI / 2;
      const isCardinal = h % 3 === 0;
      const rOuter = r - 6;
      const rInner = isCardinal ? r - 28 : r - 18;
      ctx.strokeStyle = '#1b2024';
      ctx.lineWidth = isCardinal ? 9 : 5;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rInner, cy + Math.sin(a) * rInner);
      ctx.lineTo(cx + Math.cos(a) * rOuter, cy + Math.sin(a) * rOuter);
      ctx.stroke();
    }

    // Fine minute ticks
    ctx.strokeStyle = 'rgba(27, 32, 36, 0.5)';
    ctx.lineWidth = 2;
    for (let m = 0; m < 60; m += 1) {
      if (m % 5 === 0) continue;
      const a = (m / 60) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - 10), cy + Math.sin(a) * (r - 10));
      ctx.lineTo(cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4));
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createLightPoolTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255, 221, 158, 0.58)');
    grad.addColorStop(0.45, 'rgba(255, 208, 130, 0.22)');
    grad.addColorStop(1, 'rgba(255, 198, 110, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates deterministic tileable PBR Albedo + Tangent-Space Normal + Roughness maps
 * directly via heightfield convolution (zero external image downloads, clean GPU disposal).
 */
function buildHeightfieldPbrSet(
  size: number,
  repeatX: number,
  repeatY: number,
  anisotropy: number,
  sampleCell: (x: number, y: number, rand: () => number) => { r: number; g: number; b: number; rough: number; height: number },
  normalStrength = 2.2,
): PbrTextureSet {
  const albedoCanvas = document.createElement('canvas');
  const normalCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  albedoCanvas.width = normalCanvas.width = roughCanvas.width = size;
  albedoCanvas.height = normalCanvas.height = roughCanvas.height = size;

  const albedoCtx = albedoCanvas.getContext('2d');
  const normalCtx = normalCanvas.getContext('2d');
  const roughCtx = roughCanvas.getContext('2d');
  const heights = new Float32Array(size * size);

  let seed = 7393;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  if (albedoCtx && roughCtx) {
    const aImg = albedoCtx.createImageData(size, size);
    const rImg = roughCtx.createImageData(size, size);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const s = sampleCell(x, y, rand);
        const i = y * size + x;
        const p = i * 4;
        heights[i] = s.height;
        aImg.data[p] = Math.max(0, Math.min(255, Math.round(s.r)));
        aImg.data[p + 1] = Math.max(0, Math.min(255, Math.round(s.g)));
        aImg.data[p + 2] = Math.max(0, Math.min(255, Math.round(s.b)));
        aImg.data[p + 3] = 255;

        const rv = Math.max(0, Math.min(255, Math.round(s.rough * 255)));
        rImg.data[p] = rv;
        rImg.data[p + 1] = rv;
        rImg.data[p + 2] = rv;
        rImg.data[p + 3] = 255;
      }
    }
    albedoCtx.putImageData(aImg, 0, 0);
    roughCtx.putImageData(rImg, 0, 0);
  }

  if (normalCtx) {
    const nImg = normalCtx.createImageData(size, size);
    for (let y = 0; y < size; y += 1) {
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;
      for (let x = 0; x < size; x += 1) {
        const xm = (x - 1 + size) % size;
        const xp = (x + 1) % size;
        const dx = (heights[y * size + xp] - heights[y * size + xm]) * normalStrength;
        const dy = (heights[yp * size + x] - heights[ym * size + x]) * normalStrength;
        const invLen = 1 / Math.hypot(dx, dy, 1);
        const p = (y * size + x) * 4;
        nImg.data[p] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
        nImg.data[p + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
        nImg.data[p + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
        nImg.data[p + 3] = 255;
      }
    }
    normalCtx.putImageData(nImg, 0, 0);
  }

  const configure = (c: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = anisotropy;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return tex;
  };

  const map = configure(albedoCanvas, true);
  const normalMap = configure(normalCanvas, false);
  const roughnessMap = configure(roughCanvas, false);

  return {
    map,
    normalMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

export function createAsphaltPbrMaps(anisotropy = 8): PbrTextureSet {
  return buildHeightfieldPbrSet(
    256,
    6,
    6,
    anisotropy,
    (x, y, rand) => {
      const coarse = Math.sin(x * 0.09) * Math.cos(y * 0.09) * 0.5 + 0.5;
      const grit = rand();
      const aggregate = grit > 0.84 ? 14 : grit < 0.14 ? -10 : (grit - 0.5) * 10;
      const shade = 62 + coarse * 6 + aggregate;
      const r = shade - 1;
      const g = shade + 1;
      const b = shade + 5;
      const rough = grit > 0.86 ? 0.68 : 0.82 + coarse * 0.1;
      const height = coarse * 0.25 + grit * 0.75;
      return { r, g, b, rough, height };
    },
    2.8,
  );
}

export function createConcretePaverPbrMaps(anisotropy = 8): PbrTextureSet {
  return buildHeightfieldPbrSet(
    256,
    4,
    4,
    anisotropy,
    (x, y, rand) => {
      const jointX = x % 64 < 2;
      const jointY = y % 64 < 2;
      const tileId = Math.floor(x / 64) * 7 + Math.floor(y / 64) * 13;
      const tileTint = ((tileId % 5) - 2) * 3;
      const grain = (rand() - 0.5) * 8;
      if (jointX || jointY) {
        return { r: 146, g: 138, b: 124, rough: 0.96, height: 0.08 };
      }
      const base = 216 + tileTint + grain;
      return { r: base + 4, g: base - 2, b: base - 14, rough: 0.76 + rand() * 0.12, height: 0.75 + rand() * 0.2 };
    },
    2.1,
  );
}

export function createSolarPanelPbrMaps(anisotropy = 8): PbrTextureSet {
  return buildHeightfieldPbrSet(
    256,
    2,
    1,
    anisotropy,
    (x, y, rand) => {
      const frame = x < 4 || x > 251 || y < 4 || y > 251;
      const busbar = x % 32 < 2 || y % 64 < 2;
      if (frame) {
        return { r: 192, g: 200, b: 208, rough: 0.3, height: 0.95 };
      }
      if (busbar) {
        return { r: 118, g: 142, b: 170, rough: 0.24, height: 0.65 };
      }
      const shimmer = (rand() - 0.5) * 6;
      return { r: 18 + shimmer, g: 40 + shimmer, b: 74 + shimmer, rough: 0.16, height: 0.5 };
    },
    1.6,
  );
}

export function createBrickPbrMaps(anisotropy = 8): PbrTextureSet {
  return buildHeightfieldPbrSet(
    256,
    1,
    1,
    anisotropy,
    (x, y, rand) => {
      const rowH = 16;
      const brickW = 42;
      const row = Math.floor(y / rowH);
      const offsetX = (row % 2) * (brickW / 2);
      const bx = (x + offsetX) % brickW;
      const by = y % rowH;
      const isMortar = bx < 3 || by < 3;
      if (isMortar) {
        const g = 186 + (rand() - 0.5) * 14;
        return { r: g + 4, g, b: g - 10, rough: 0.96, height: 0.12 };
      }
      const col = Math.floor((x + offsetX) / brickW);
      const brickHash = ((row * 31 + col * 17) % 13) - 6;
      const grit = (rand() - 0.5) * 14;
      const r = 152 + brickHash * 3.0 + grit;
      const g = 74 + brickHash * 1.4 + grit * 0.6;
      const b = 56 + brickHash * 1.0 + grit * 0.5;
      return { r, g, b, rough: 0.84 + rand() * 0.1, height: 0.72 + rand() * 0.25 };
    },
    3.0,
  );
}

export function createLimestonePbrMaps(anisotropy = 8): PbrTextureSet {
  return buildHeightfieldPbrSet(
    256,
    1,
    1,
    anisotropy,
    (x, y, rand) => {
      const courseH = 32;
      const blockW = 64;
      const row = Math.floor(y / courseH);
      const offset = (row % 2) * 32;
      const bx = (x + offset) % blockW;
      const by = y % courseH;
      const seam = bx < 2 || by < 2;
      if (seam) {
        return { r: 174, g: 165, b: 149, rough: 0.94, height: 0.2 };
      }
      const col = Math.floor((x + offset) / blockW);
      const tint = (((row * 19 + col * 29) % 7) - 3) * 3.5;
      const pit = rand() < 0.04 ? -12 : (rand() - 0.5) * 8;
      const v = 219 + tint + pit;
      return { r: v + 3, g: v - 3, b: v - 16, rough: 0.74 + rand() * 0.12, height: 0.78 + rand() * 0.18 };
    },
    2.2,
  );
}

export function createSlateRoofPbrMaps(anisotropy = 8): PbrTextureSet {
  return buildHeightfieldPbrSet(
    256,
    1,
    1,
    anisotropy,
    (x, y, rand) => {
      const rowH = 24;
      const tileW = 32;
      const row = Math.floor(y / rowH);
      const ox = (row % 2) * 16;
      const tx = (x + ox) % tileW;
      const ty = y % rowH;
      const gap = tx < 2 || ty < 2;
      const col = Math.floor((x + ox) / tileW);
      const shade = (((row * 13 + col * 23) % 9) - 4) * 3.5;
      if (gap) {
        return { r: 40, g: 48, b: 56, rough: 0.92, height: 0.15 };
      }
      const grad = (ty / rowH) * 0.45;
      const grit = (rand() - 0.5) * 8;
      const base = 66 + shade + grit;
      return { r: base - 4, g: base + 2, b: base + 12, rough: 0.68 + rand() * 0.14, height: 0.48 + grad };
    },
    2.6,
  );
}

export function createTurfPbrMaps(anisotropy = 8): PbrTextureSet {
  return buildHeightfieldPbrSet(
    256,
    18,
    18,
    anisotropy,
    (x, y, rand) => {
      const tuft = Math.sin(x * 0.17) * Math.cos(y * 0.17) * 0.5 + 0.5;
      const blade = rand();
      return {
        r: 255,
        g: 255,
        b: 255,
        rough: 0.84 + blade * 0.14,
        height: 0.25 + tuft * 0.25 + blade * 0.5,
      };
    },
    2.8,
  );
}

export function createBarkPbrMaps(anisotropy = 8): PbrTextureSet {
  return buildHeightfieldPbrSet(
    128,
    1,
    3,
    anisotropy,
    (x, y, rand) => {
      const furrow = Math.sin((x / 128) * Math.PI * 12 + Math.sin(y * 0.14) * 1.4) * 0.5 + 0.5;
      const grain = rand();
      const shade = 165 + furrow * 55 + (grain - 0.5) * 24;
      return {
        r: shade,
        g: shade * 0.94,
        b: shade * 0.88,
        rough: 0.86 + grain * 0.12,
        height: furrow * 0.72 + grain * 0.28,
      };
    },
    3.2,
  );
}

export function createGardenMulchPbrMaps(anisotropy = 8): PbrTextureSet {
  return buildHeightfieldPbrSet(
    128,
    3,
    3,
    anisotropy,
    (_x, _y, rand) => {
      const chip = rand();
      const v = 56 + chip * 34;
      return {
        r: v + 18,
        g: v + 4,
        b: v - 8,
        rough: 0.92 + chip * 0.06,
        height: 0.2 + chip * 0.8,
      };
    },
    2.8,
  );
}

export function createFoliageSprigTextures(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  dispose: () => void;
} {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  const normCanvas = document.createElement('canvas');
  colorCanvas.width = normCanvas.width = size;
  colorCanvas.height = normCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');
  const nCtx = normCanvas.getContext('2d');

  if (cCtx && nCtx) {
    cCtx.clearRect(0, 0, size, size);
    nCtx.fillStyle = 'rgb(128, 128, 255)';
    nCtx.fillRect(0, 0, size, size);

    let seed = 3191;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Draw 54 overlapping botanical oval leaves radiating from sprig core
    for (let i = 0; i < 54; i += 1) {
      const radial = Math.sqrt(rand()) * 84;
      const ang = rand() * Math.PI * 2;
      const cx = size / 2 + Math.cos(ang) * radial;
      const cy = size / 2 + Math.sin(ang) * radial;
      const rx = 18 + rand() * 16;
      const ry = 10 + rand() * 9;
      const rot = ang + (rand() - 0.5) * 0.9;
      const lum = Math.round(205 + (1 - radial / 95) * 48 + (rand() - 0.5) * 26);

      cCtx.save();
      cCtx.translate(cx, cy);
      cCtx.rotate(rot);
      cCtx.fillStyle = `rgb(${Math.min(255, lum)}, ${Math.min(255, lum)}, ${Math.min(255, lum - 6)})`;
      cCtx.beginPath();
      cCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      cCtx.fill();
      cCtx.restore();

      // Tilt leaf normal slightly outward from center for lush sunlit micro-shading
      const nx = Math.round(128 + Math.cos(rot) * 34);
      const ny = Math.round(128 + Math.sin(rot) * 34);
      nCtx.save();
      nCtx.translate(cx, cy);
      nCtx.rotate(rot);
      nCtx.fillStyle = `rgb(${nx}, ${ny}, 240)`;
      nCtx.beginPath();
      nCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      nCtx.fill();
      nCtx.restore();
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.anisotropy = 4;

  return {
    map,
    normalMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
    },
  };
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 60);
    grad.addColorStop(0, 'rgba(10, 14, 16, 0.58)');
    grad.addColorStop(0.55, 'rgba(10, 14, 16, 0.32)');
    grad.addColorStop(0.85, 'rgba(10, 14, 16, 0.08)');
    grad.addColorStop(1, 'rgba(10, 14, 16, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createAdditiveHaloTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255, 246, 224, 0.92)');
    grad.addColorStop(0.25, 'rgba(255, 222, 160, 0.45)');
    grad.addColorStop(0.6, 'rgba(255, 198, 118, 0.14)');
    grad.addColorStop(1, 'rgba(255, 190, 100, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

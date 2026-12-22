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

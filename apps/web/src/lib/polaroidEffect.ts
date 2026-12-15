/**
 * Direct-flash instant-film (Instax / Polaroid) emulsion look applied on
 * live camera <canvas> capture. Uses GPU-accelerated Canvas 2D compositing
 * and a lazily cached 128x128 grain tile so mobile execution stays < 30ms.
 */

let cachedGrainTile: HTMLCanvasElement | null = null;

function getGrainTile(): HTMLCanvasElement | null {
  if (cachedGrainTile) return cachedGrainTile;
  if (typeof document === 'undefined') return null;

  const size = 128;
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;

  const imgData = tctx.createImageData(size, size);
  const data = imgData.data;

  // Deterministic lightweight LCG so grain texture is crisp and consistent
  let seed = 0x51a7c3;
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const delta = ((seed >>> 24) / 255 - 0.5) * 52;
    const v = Math.max(0, Math.min(255, 128 + delta));
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }

  tctx.putImageData(imgData, 0, 0);
  cachedGrainTile = tile;
  return tile;
}

export function applyPolaroidFilmLook(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): void {
  if (width <= 0 || height <= 0) return;

  ctx.save();
  // Reset any mirror transform applied during front-camera drawImage
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  // 1. Gently lifted milky blacks with a subtle vintage cool-green shadow cast
  ctx.globalCompositeOperation = 'lighten';
  ctx.fillStyle = 'rgba(18, 29, 25, 0.14)';
  ctx.fillRect(0, 0, width, height);

  // 2. Warm instant-film highlights & gentle contrast boost
  ctx.globalCompositeOperation = 'soft-light';
  ctx.fillStyle = 'rgba(255, 239, 212, 0.22)';
  ctx.fillRect(0, 0, width, height);

  // 3a. Direct on-camera Xenon flash center bloom
  const cx = width * 0.5;
  const cy = height * 0.44;
  const flashRadius = Math.max(width, height) * 0.62;
  const flashGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, flashRadius);
  flashGrad.addColorStop(0, 'rgba(255, 253, 245, 0.24)');
  flashGrad.addColorStop(0.42, 'rgba(255, 248, 236, 0.08)');
  flashGrad.addColorStop(1, 'rgba(255, 248, 236, 0)');

  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = flashGrad;
  ctx.fillRect(0, 0, width, height);

  // 3b. Natural warm-dark corner vignette (direct-flash falloff)
  const innerVig = Math.min(width, height) * 0.36;
  const outerVig = Math.hypot(width, height) * 0.58;
  const vigGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    innerVig,
    width * 0.5,
    height * 0.5,
    outerVig
  );
  vigGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vigGrad.addColorStop(0.62, 'rgba(22, 18, 14, 0.06)');
  vigGrad.addColorStop(1, 'rgba(18, 14, 11, 0.42)');

  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = vigGrad;
  ctx.fillRect(0, 0, width, height);

  // 4. Ultra-fine organic film grain
  const grainTile = getGrainTile();
  if (grainTile) {
    const pattern = ctx.createPattern(grainTile, 'repeat');
    if (pattern) {
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = 0.085;
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, width, height);
    }
  }

  ctx.restore();
}

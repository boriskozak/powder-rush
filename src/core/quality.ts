export type Tier = 'low' | 'medium' | 'high' | 'ultra';
export interface Quality {
  tier: Tier; maxPixelRatio: number; msaa: number; clipCells: number; shadowSize: number;
  nearTrees: number; nearTreeDist: number; treeDensity: number; spray: number; trackSize: number; bloomLevels: number; detail: number; fullTreeDist: number; rockDist: number; aniso: number; furLayers: number;
}
const TIERS: Record<Tier, Quality> = {
  low:    { tier: 'low', maxPixelRatio: 1.25, msaa: 0, clipCells: 96, shadowSize: 1024, nearTrees: 40, nearTreeDist: 42, treeDensity: .55, spray: 900, trackSize: 1024, bloomLevels: 4, detail: 0, fullTreeDist: 10, rockDist: 260, aniso: 1, furLayers: 8 },
  medium: { tier: 'medium', maxPixelRatio: 1.5, msaa: 2, clipCells: 128, shadowSize: 1024, nearTrees: 80, nearTreeDist: 56, treeDensity: .8, spray: 1800, trackSize: 1024, bloomLevels: 5, detail: 1, fullTreeDist: 20, rockDist: 420, aniso: 4, furLayers: 14 },
  high:   { tier: 'high', maxPixelRatio: 1.75, msaa: 4, clipCells: 192, shadowSize: 2048, nearTrees: 170, nearTreeDist: 95, treeDensity: 1, spray: 3500, trackSize: 2048, bloomLevels: 6, detail: 1, fullTreeDist: 38, rockDist: 800, aniso: 8, furLayers: 20 },
  ultra:  { tier: 'ultra', maxPixelRatio: 2, msaa: 4, clipCells: 256, shadowSize: 4096, nearTrees: 320, nearTreeDist: 140, treeDensity: 1, spray: 6000, trackSize: 2048, bloomLevels: 6, detail: 1, fullTreeDist: 60, rockDist: 1400, aniso: 8, furLayers: 24 },
};
export const isTouch = () => matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1 && matchMedia('(hover: none)').matches;

export function detectTier(gl: WebGL2RenderingContext): Tier {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).toLowerCase();
  if (/swiftshader|llvmpipe|basic render/.test(gpu)) return 'low';
  if (isTouch()) return /apple|adreno \(tm\) [78]|mali-g7[1-9]|immortalis|xclipse/.test(gpu) ? 'medium' : 'low';
  if (/rtx|radeon rx [67-9]|apple m\d (pro|max|ultra)|apple m[3-9]/.test(gpu)) return 'ultra';
  if (/intel(?!.*arc)|uhd|iris/.test(gpu)) return 'medium';
  return 'high';
}
export const isTier = (t: string | null | undefined): t is Tier => t === 'low' || t === 'medium' || t === 'high' || t === 'ultra';
/** Unknown tiers (a hand-typed ?detail=, a stale saved value) fall back to high instead of spreading undefined. */
export const quality = (t: Tier): Quality => ({ ...(isTier(t) ? TIERS[t] : TIERS.high) });

import { unzlibSync } from 'fflate';

/** Decodes a 16-bit greyscale PNG. Canvas would clip it to 8 bits, so height maps are read directly. */
export function decodePng16(buf: ArrayBuffer): { width: number; height: number; data: Uint16Array } {
  const u8 = new Uint8Array(buf), dv = new DataView(buf);
  let p = 8, width = 0, height = 0;
  const parts: Uint8Array[] = [];
  while (p < u8.length) {
    const len = dv.getUint32(p), type = String.fromCharCode(...u8.subarray(p + 4, p + 8)), body = p + 8;
    if (type === 'IHDR') {
      width = dv.getUint32(body); height = dv.getUint32(body + 4);
      if (u8[body + 8] !== 16 || u8[body + 9] !== 0) throw new Error('Height map must be 16-bit greyscale');
    } else if (type === 'IDAT') parts.push(u8.subarray(body, body + len));
    p = body + len + 4;
  }
  const z = new Uint8Array(parts.reduce((n, a) => n + a.length, 0));
  let o = 0;
  for (const a of parts) { z.set(a, o); o += a.length; }
  const raw = unzlibSync(z), stride = width * 2, out = new Uint8Array(stride * height), bpp = 2;
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, row = y * stride, up = row - stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? out[row + i - bpp] : 0, b = y ? out[up + i] : 0, c = y && i >= bpp ? out[up + i - bpp] : 0;
      let v = raw[src + i];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[row + i] = v;
    }
  }
  const data = new Uint16Array(width * height);
  for (let i = 0; i < data.length; i++) data[i] = (out[i * 2] << 8) | out[i * 2 + 1];
  return { width, height, data };
}

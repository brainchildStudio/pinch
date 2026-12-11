// PNG 읽기와 쓰기(외부 도구 없이 zlib 만). 읽기는 8·16비트, 인터레이스 없는 그레이·RGB·RGBA 만 받는다.
import { deflateSync, inflateSync } from "node:zlib";
import type { Img } from "../src/lib/sheet.ts";

const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export const isPng = (b: Buffer) => b.length > 8 && b.subarray(0, 8).equals(SIG);

export function decodePng(buf: Buffer): Img {
  if (!isPng(buf)) throw new Error("PNG 가 아니에요");
  let w = 0, h = 0, depth = 0, ctype = 0;
  const idat: Buffer[] = [];
  for (let p = 8; p < buf.length; ) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString("latin1", p + 4, p + 8);
    const body = buf.subarray(p + 8, p + 8 + len);
    if (type === "IHDR") {
      w = body.readUInt32BE(0);
      h = body.readUInt32BE(4);
      depth = body[8];
      ctype = body[9];
      if (body[12] !== 0) throw new Error("인터레이스 PNG 는 못 읽어요");
    } else if (type === "IDAT") idat.push(body);
    p += 12 + len;
  }
  const ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[ctype as 0 | 2 | 4 | 6];
  if (!ch || (depth !== 8 && depth !== 16)) throw new Error(`지원하지 않는 PNG 형식이에요 (색 ${ctype}, ${depth}비트)`);
  const bpp = ch * (depth / 8);
  const stride = w * bpp;
  const raw = inflateSync(Buffer.concat(idat));
  const cur = Buffer.alloc(stride);
  let prev = Buffer.alloc(stride);
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    raw.copy(cur, 0, y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let add = 0;
      if (f === 1) add = a;
      else if (f === 2) add = b;
      else if (f === 3) add = (a + b) >> 1;
      else if (f === 4) {
        const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c);
        add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[i] = (cur[i] + add) & 255;
    }
    const step = depth / 8;
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const s = x * bpp;
      const v = (k: number) => cur[s + k * step];
      if (ch === 1 || ch === 2) data.set([v(0), v(0), v(0), ch === 2 ? v(1) : 255], o);
      else data.set([v(0), v(1), v(2), ch === 4 ? v(3) : 255], o);
    }
    prev = Buffer.from(cur);
  }
  return { w, h, data };
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (b: Buffer) => {
  let c = 0xffffffff;
  for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, body: Buffer) => {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, "latin1");
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, tail]);
};

export function encodePng(img: Img): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(img.w, 0);
  ihdr.writeUInt32BE(img.h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const rows = Buffer.alloc((img.w * 4 + 1) * img.h);
  for (let y = 0; y < img.h; y++) Buffer.from(img.data.buffer, img.data.byteOffset + y * img.w * 4, img.w * 4).copy(rows, y * (img.w * 4 + 1) + 1);
  return Buffer.concat([SIG, chunk("IHDR", ihdr), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

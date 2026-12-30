// Validate only newly uploaded soundtracks; stored legacy URLs remain valid.
const MP3_TYPES = new Set(['audio/mpeg', 'audio/mp3', 'audio/x-mp3', 'audio/x-mpeg', 'audio/mpeg3', 'audio/x-mpeg3']);

export function isMp3Audio(bytes) {
  let start = 0;
  if (bytes.length >= 10 && bytes[0] === 73 && bytes[1] === 68 && bytes[2] === 51) {
    if (bytes.slice(6, 10).some((value) => value > 127)) return false;
    start = 10 + (bytes[6] * 2097152 + bytes[7] * 16384 + bytes[8] * 128 + bytes[9]);
    if (bytes[3] === 4 && (bytes[5] & 16)) start += 10;
  }
  // A tag alone is not audio. Find a complete MPEG Layer III frame after it.
  for (let at = start; at < Math.min(start + 4096, bytes.length - 3); at++) {
    if (bytes[at] !== 255 || (bytes[at + 1] & 224) !== 224) continue;
    const version = (bytes[at + 1] >> 3) & 3;
    const layer = (bytes[at + 1] >> 1) & 3;
    const bitrateIndex = bytes[at + 2] >> 4;
    const sampleIndex = (bytes[at + 2] >> 2) & 3;
    if (version === 1 || layer !== 1 || bitrateIndex === 0 || bitrateIndex === 15 || sampleIndex === 3) continue;
    const rates = version === 3 ? [0,32,40,48,56,64,80,96,112,128,160,192,224,256,320] : [0,8,16,24,32,40,48,56,64,80,96,112,128,144,160];
    const sampleRate = [44100,48000,32000][sampleIndex] / (version === 3 ? 1 : version === 2 ? 2 : 4);
    const length = Math.floor((version === 3 ? 144000 : 72000) * rates[bitrateIndex] / sampleRate) + ((bytes[at + 2] >> 1) & 1);
    if (at + length <= bytes.length) return true;
  }
  return false;
}

export async function mp3FileProblem(file, maxBytes) {
  if (!file.size || file.size > maxBytes) return 'size';
  const type = file.type.toLowerCase();
  if (!/\.mp3$/i.test(file.name) || (type && type !== 'application/octet-stream' && !MP3_TYPES.has(type))) return 'format';
  return isMp3Audio(new Uint8Array(await file.arrayBuffer())) ? null : 'format';
}

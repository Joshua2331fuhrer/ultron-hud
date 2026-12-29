export function float32ToInt16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }
  return btoa(binary);
}

export function base64ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const byteLength = binary.length;
  const bytes = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(byteLength / 2);
  const view = new DataView(bytes.buffer);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    const int16 = view.getInt16(i * 2, true);
    float32[i] = int16 / 32768;
  }
  return float32;
}

export interface FrequencyMetrics {
  level: number;
  bass: number;
  mid: number;
  treble: number;
}

export function computeFrequencyMetrics(
  analyser: AnalyserNode | null,
  bins: Uint8Array<ArrayBuffer>,
  out: FrequencyMetrics
): FrequencyMetrics {
  if (!analyser) {
    out.level = 0;
    out.bass = 0;
    out.mid = 0;
    out.treble = 0;
    return out;
  }

  analyser.getByteFrequencyData(bins);
  const len = bins.length;
  if (len === 0) {
    out.level = 0;
    out.bass = 0;
    out.mid = 0;
    out.treble = 0;
    return out;
  }

  const bassEnd = Math.max(1, Math.floor(len * 0.18));
  const midEnd = Math.max(bassEnd + 1, Math.floor(len * 0.55));

  let bassSum = 0;
  let midSum = 0;
  let trebleSum = 0;

  for (let i = 0; i < len; i++) {
    const v = bins[i] / 255;
    if (i < bassEnd) bassSum += v;
    else if (i < midEnd) midSum += v;
    else trebleSum += v;
  }

  out.bass = bassSum / bassEnd;
  out.mid = midSum / (midEnd - bassEnd);
  out.treble = trebleSum / Math.max(1, len - midEnd);
  out.level = out.bass * 0.45 + out.mid * 0.35 + out.treble * 0.2;
  return out;
}

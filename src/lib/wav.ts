// PCM de 16 bits, canales intercalados.
export function wavClip(buffer: AudioBuffer, start: number, end: number) {
  const rate = buffer.sampleRate;
  const first = Math.max(0, Math.floor(start * rate)),
    last = Math.min(buffer.length, Math.ceil(end * rate));
  const channels = buffer.numberOfChannels;
  const length = (last - first) * 2 * channels;
  if (!(length > 0) || length > 45 * 1024 * 1024) throw Error("Selecciona un intervalo entre 1 muestra y 45 MB.");
  const bytes = new Uint8Array(length + 44),
    view = new DataView(bytes.buffer);
  function tag(at: number, label: string) {
    bytes.set(new TextEncoder().encode(label), at);
  }
  tag(0, "RIFF");
  view.setUint32(4, length + 36, true);
  tag(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, length, true);
  for (let ch = 0; ch < channels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = first; i < last; i++) view.setInt16(44 + ((i - first) * channels + ch) * 2, Math.round(Math.min(1, Math.max(-1, data[i])) * 32767), true);
  }
  return bytes;
}

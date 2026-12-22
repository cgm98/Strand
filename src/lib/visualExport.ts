// Una página con la imagen JPEG del lienzo, sin volver a comprimirla.
export function canvasPDF(canvas: HTMLCanvasElement) {
  const jpeg = Uint8Array.from(atob(canvas.toDataURL("image/jpeg", 0.95).split(",")[1]), (c) => c.charCodeAt(0));
  const blocks: Uint8Array[] = [],
    offsets: number[] = [];
  let pos = 0;
  function append(input: string | Uint8Array) {
    const data = typeof input === "string" ? new TextEncoder().encode(input) : input;
    blocks.push(data);
    pos += data.length;
  }
  function object(id: number, content: string) {
    offsets.push(pos);
    append(id + " 0 obj\n" + content + "\nendobj\n");
  }
  const { width, height } = canvas;
  const w = width / 2,
    h = height / 2;
  append("%PDF-1.4\n");
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  object(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Image 4 0 R >> >> /Contents 5 0 R >>`);
  offsets.push(pos);
  append(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
  );
  append(jpeg);
  append("\nendstream\nendobj\n");
  const content = `q ${w} 0 0 ${h} 0 0 cm /Image Do Q`;
  object(5, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  const xref = pos;
  append("xref\n0 6\n0000000000 65535 f \n");
  for (const offset of offsets) append(String(offset).padStart(10, "0") + " 00000 n \n");
  append("trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n" + xref + "\n%%EOF");
  const bytes = new Uint8Array(pos);
  let cursor = 0;
  for (const part of blocks) {
    bytes.set(part, cursor);
    cursor += part.length;
  }
  return bytes;
}

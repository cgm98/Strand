export const profiles = {
  Estándar: ["sans", 16, 1.8, 1200, 4],
  Editorial: ["serif", 18, 1.75, 760, 8],
  Desarrollador: ["mono", 15, 1.6, 1200, 2],
  Compacto: ["sans", 14, 1.45, 960, 0],
  Lectura: ["serif", 20, 1.85, 720, 10],
} as const;

export function readingProfile(name: keyof typeof profiles) {
  const [font, size, leading, width, spacing] = profiles[name];
  return { font: String(font), size: Number(size), leading: Number(leading), width: Number(width), spacing: Number(spacing) };
}

export const readingKey = "strand.reading.v1";
export function readPreferences() {
  const defaults = { ...readingProfile("Estándar"), focus: false, typewriter: false };
  try {
    const saved = JSON.parse(localStorage.getItem(readingKey) || "null");
    if (
      saved &&
      ["sans", "serif", "mono"].includes(saved.font) &&
      saved.size >= 13 &&
      saved.size <= 24 &&
      saved.leading >= 1.3 &&
      saved.leading <= 2.2 &&
      saved.width >= 560 &&
      saved.width <= 1440
    ) {
      return {
        font: String(saved.font),
        size: Number(saved.size),
        leading: Number(saved.leading),
        width: Number(saved.width),
        spacing: Number.isInteger(saved.spacing) && saved.spacing >= 0 && saved.spacing <= 20 ? Number(saved.spacing) : defaults.spacing,
        focus: saved.focus === true,
        typewriter: saved.typewriter === true,
      };
    }
  } catch {
    /* Almacenamiento local no disponible. */
  }
  return defaults;
}

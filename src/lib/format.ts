/** Format Rupiah deterministik: Rp1.234.567 (tanpa bergantung ICU/locale). */
export function rupiah(n: number): string {
  const rounded = Math.round(n);
  const sign = rounded < 0 ? "-" : "";
  const digits = String(Math.abs(rounded)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sign}Rp${digits}`;
}

export function groupDigits(n: number): string {
  return String(Math.max(0, Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  const pad = (x: number) => String(x).padStart(2, "0");
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${pad(d.getHours())}.${pad(d.getMinutes())}`;
}

export function fileStamp(date = new Date()): string {
  const pad = (x: number) => String(x).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

export function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "rampokan"
  );
}

export function percentLabel(p: number): string {
  return `${Number.isInteger(p) ? p : p.toFixed(1).replace(/\.0$/, "")}%`;
}

/** Persentase gaya Indonesia dengan satu desimal bila perlu: 62,5% / 100%. */
export function percentId(p: number): string {
  const v = Math.round(Math.min(100, Math.max(0, p)) * 10) / 10;
  return `${Number.isInteger(v) ? v : String(v).replace(".", ",")}%`;
}

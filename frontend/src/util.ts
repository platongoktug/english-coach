export function dueLabel(days: number): string {
  if (days < 1 / 24) return `${Math.max(1, Math.round(days * 1440))} dk`;
  if (days < 1) return `${Math.round(days * 24)} sa`;
  if (days < 30) return `${Math.round(days)} gün`;
  if (days < 365) return `${Math.round(days / 30)} ay`;
  return `${(days / 365).toFixed(1)} yıl`;
}

export const fmtDate = (iso: string, withTime = false) =>
  new Date(iso).toLocaleString("tr-TR", withTime ? { dateStyle: "medium", timeStyle: "short" } : { day: "numeric", month: "long" });

export function download(name: string, content: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

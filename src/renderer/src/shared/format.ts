/**
 * Formatadores puros de tempo e tamanho (sem Date.now / toLocaleString no render).
 */

/** mm:ss (porta de formatTime do NowPlayingModal): `00:00` para inválidos. */
export function formatTime(seconds?: number): string {
  if (!seconds || isNaN(seconds) || seconds <= 0) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

/** Texto acessível do scrubber: "1 minuto e 23 segundos de 3 minutos". */
export function formatSpokenDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  const parts: string[] = [];
  if (mins > 0) parts.push(`${mins} ${mins === 1 ? 'minuto' : 'minutos'}`);
  if (secs > 0 || mins === 0) parts.push(`${secs} ${secs === 1 ? 'segundo' : 'segundos'}`);
  return parts.join(' e ');
}

export function formatScrubberValueText(position: number, duration: number): string {
  return `${formatSpokenDuration(position)} de ${formatSpokenDuration(duration)}`;
}

/** Megabytes com 1 casa decimal e vírgula (pt-BR determinístico). */
export function formatMegabytes(bytes: number): string {
  const mb = Math.max(0, bytes || 0) / (1024 * 1024);
  return `${mb.toFixed(1).replace('.', ',')} MB`;
}

/** Duração total legível ("1 h 05 min", "23 min"). */
export function formatTotalDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  if (hours > 0) return `${hours} h ${minutes.toString().padStart(2, '0')} min`;
  if (minutes > 0) return `${minutes} min`;
  return `${safe} s`;
}

/** "1 música", "12 músicas". */
export function formatTrackCount(count: number): string {
  return `${count} ${count === 1 ? 'música' : 'músicas'}`;
}

const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** "22 dez 2026" no fuso local; vazio para datas ausentes. */
export function formatShortDate(timestamp?: number): string {
  if (!timestamp) return '';
  const d = new Date(timestamp);
  return Number.isNaN(d.getTime()) ? '' : `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

/** Nome de arquivo seguro: `/[\\/:*?"<>|]/g → '_'`, máx. 120 caracteres. */
export function sanitizeFileName(name: string, maxLength = 120): string {
  const cleaned = (name || '').replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim();
  return (cleaned || 'Sonary').slice(0, maxLength);
}

/** YYYYMMDD em UTC (determinístico). */
export function formatDateStamp(date: Date): string {
  const y = date.getUTCFullYear();
  const m = (date.getUTCMonth() + 1).toString().padStart(2, '0');
  const d = date.getUTCDate().toString().padStart(2, '0');
  return `${y}${m}${d}`;
}

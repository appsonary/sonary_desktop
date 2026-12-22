/**
 * CTA "Baixar App Android (.apk)" (§8.6) em 3 variantes: sidebar compacta, menu mobile e card completo (/support).
 * iOS: informativo ("Disponível para Android"). Android: destaque discreto (borda #FF0000 1 px).
 */
import { Download, Smartphone } from 'lucide-react';
import { useAndroidRelease } from '@/hooks/useAndroidRelease';
import { downloadHrefFor, firstReleaseNoteLines } from '@/services/androidRelease';
import { formatMegabytes } from '@/shared/format';
import { Tooltip } from '@/components/ui/Tooltip';

export function AndroidAppCta({ variant, collapsed = false }: { variant: 'sidebar' | 'menu' | 'card'; collapsed?: boolean }) {
  const { result, platform, loading } = useAndroidRelease();
  const href = downloadHrefFor(result);
  const release = result.release;
  const isIOS = platform === 'ios';
  const label = isIOS ? 'Disponível para Android' : variant === 'sidebar' ? 'App Android' : 'Baixar App Android (.apk)';
  const meta = release
    ? `v${release.versionName}${release.sizeBytes ? ` · ${formatMegabytes(release.sizeBytes)}` : ''}`
    : loading
      ? 'Verificando versão…'
      : 'Última versão no GitHub';

  if (variant === 'sidebar') {
    const link = (
      <a
        href={href}
        target="_blank"
        rel="noopener"
        className={`press flex items-center gap-3 rounded-card border text-caption text-secondary hover:bg-additive ${
          collapsed ? 'min-h-11 justify-center' : 'min-h-[60px] px-3'
        } ${platform === 'android' ? 'border-brand' : 'border-border'}`}
      >
        <Smartphone size={20} className="shrink-0 text-text" aria-hidden />
        {!collapsed ? (
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-track font-bold text-text">{label}</span>
            <span className="truncate text-caption text-secondary">{isIOS || loading ? meta : 'Baixar a última versão'}</span>
          </span>
        ) : (
          <span className="sr-only">{label}</span>
        )}
      </a>
    );
    return collapsed ? <Tooltip label={label} side="right">{link}</Tooltip> : link;
  }

  if (variant === 'menu') {
    return (
      <a href={href} target="_blank" rel="noopener" className="press flex min-h-[50px] items-center gap-4 rounded-card px-3 transition-colors duration-150 ease-out-sonary hover:bg-hover">
        <Smartphone size={20} strokeWidth={1.6} className="text-secondary" aria-hidden />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[15.5px] font-normal tracking-[-0.15px] text-text">{label}</span>
          <span className="text-caption text-secondary">{meta}</span>
        </span>
      </a>
    );
  }

  const notes = release ? firstReleaseNoteLines(release.releaseNotes) : [];
  return (
    <section
      aria-labelledby="android-cta-title"
      className={`flex flex-col gap-3 rounded-dialog bg-card p-6 ${platform === 'android' ? 'border border-brand' : ''}`}
    >
      <div className="flex flex-col items-start gap-3">
        <span aria-hidden className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-additive">
          <Smartphone size={24} className="text-text" />
        </span>
        <div className="w-full min-w-0 flex-1">
          <h2 id="android-cta-title" className="text-section font-bold text-text">
            Leve no bolso
          </h2>
          <p className="mt-1 text-track text-secondary">{isIOS ? 'Disponível para Android. No iPhone, use o Sonary Web instalado na Tela de Início.' : 'Suas músicas no celular, com o app para Android.'}</p>
          {!isIOS ? <p className="mt-1 text-caption text-secondary">{meta}</p> : null}
          {notes.length > 0 ? (
            <ul className="mt-3 list-disc space-y-1 pl-4 text-caption text-secondary">
              {notes.map((n) => (
                <li key={n} className="[overflow-wrap:anywhere]">{n}</li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
      {!isIOS ? (
        <a
          href={href}
          target="_blank"
          rel="noopener"
          className="press mt-auto inline-flex self-start h-11 items-center gap-2 rounded-full bg-text px-5 text-track font-bold text-inverse hover:opacity-90"
        >
          <Download size={18} aria-hidden />
          {release ? 'Baixar para Android' : 'Abrir página de versões'}
        </a>
      ) : null}
    </section>
  );
}

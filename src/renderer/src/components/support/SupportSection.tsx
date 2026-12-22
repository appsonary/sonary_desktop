/**
 * /support: "PROJETO INDEPENDENTE" / "Apoie o Sonary". O bloco Pix segue desligado, como no app
 * (SHOW_PIX_SUPPORT=false: os dados ainda são de exemplo).
 */
import { Copy, Globe, HandHeart, Share2 } from 'lucide-react';
import { useState } from 'react';
import { buildPixPayload, copyTextToClipboard, formatPixAmountBrl, parsePixAmount, PIX_CONFIG, PIX_PRESET_OPTIONS, type PixPresetId } from '@/shared/pixMock';
import { Button } from '@/components/ui/Button';
import { AndroidAppCta } from '@/components/shell/AndroidAppCta';
import { BrandHeader } from '@/components/shell/BrandHeader';
import { AtmosphericGradient } from '@/components/visual/AtmosphericGradient';
import { toast } from '@/stores/uiStore';
import { PixQrCode } from './PixQrCode';

export const SONARY_OFFICIAL_SITE_URL = 'https://appsonary.com/';
export const SHOW_PIX_SUPPORT = false;

export function PixSupportCard() {
  const [preset, setPreset] = useState<PixPresetId>('5');
  const [custom, setCustom] = useState('');
  const amount = preset === 'other' ? parsePixAmount(custom) : PIX_PRESET_OPTIONS.find((p) => p.id === preset)!.amount;
  const payload = buildPixPayload(amount);
  const copyKeyOnly = preset === 'other' && amount === null;

  const copy = async () => {
    const ok = await copyTextToClipboard(copyKeyOnly ? PIX_CONFIG.pixKey : payload);
    if (ok) toast(copyKeyOnly ? 'Chave Pix copiada!' : 'Código Pix copiado!', 'success');
    else toast('Não foi possível copiar. Copie manualmente.', 'error');
  };

  return (
    <section aria-labelledby="pix-title" className="flex flex-col gap-4 rounded-[14px] border border-border bg-card p-[18px]" data-testid="pix-card">
      <h2 id="pix-title" className="text-card font-bold text-text">
        Pix para contribuir
      </h2>
      <div role="radiogroup" aria-label="Valor" className="flex gap-2">
        {PIX_PRESET_OPTIONS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={preset === p.id}
            onClick={() => setPreset(p.id)}
            className={`press h-11 flex-1 rounded-chip border-[1.5px] px-2 text-[13px] ${preset === p.id ? 'border-brand bg-[rgba(255,0,0,0.14)] font-bold text-text' : 'border-border bg-chip font-semibold text-secondary hover:bg-chip-hover hover:text-text'}`}
          >
            {p.label}
          </button>
        ))}
      </div>
      {preset === 'other' ? (
        <input
          inputMode="decimal"
          aria-label="Valor personalizado em reais"
          placeholder="R$ 0,00"
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          className="h-11 rounded-chip border border-border-subtle bg-elevated px-3 text-track text-text outline-none focus:border-[rgba(255,255,255,0.35)]"
        />
      ) : null}
      <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
        <PixQrCode payload={payload} />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="text-track text-text">{formatPixAmountBrl(amount)}</p>
          <p className="text-caption break-all text-secondary">{PIX_CONFIG.merchantDisplayName}</p>
          <Button variant="primary" icon={<Copy size={18} />} onClick={() => void copy()}>
            {copyKeyOnly ? 'Copiar chave Pix' : 'Copiar código Pix'}
          </Button>
        </div>
      </div>
    </section>
  );
}

export function SupportSection() {
  const shareSite = async () => {
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    if (typeof nav.share === 'function') {
      try {
        await nav.share({ title: 'Sonary', text: 'Só você e a música.', url: SONARY_OFFICIAL_SITE_URL });
        return;
      } catch {
        // cancelado → copia
      }
    }
    const ok = await copyTextToClipboard(SONARY_OFFICIAL_SITE_URL);
    toast(ok ? 'Link do site copiado!' : 'Não foi possível copiar o link.', ok ? 'success' : 'error');
  };

  return (
    <div className="relative min-h-dvh">
      <AtmosphericGradient height={520} />
      <BrandHeader />
      <div className="relative mx-auto flex max-w-[1400px] flex-col gap-6 px-4 pb-10 pt-3 md:gap-8 md:px-8 md:pt-16">
        <header className="flex max-w-[720px] flex-col gap-2 md:gap-4">
          <p className="text-track font-medium text-text">Projeto independente</p>
          <h1 className="text-[34px] leading-[38px] font-extrabold tracking-[-0.03em] text-text md:text-[56px] md:leading-[62px] xl:text-hero xl:leading-[76px]">Apoie o Sonary</h1>
          <p className="text-track text-text md:text-[16px] md:leading-6">O Sonary é feito por uma pessoa, sem anúncios e sem contas. Seu apoio mantém o projeto vivo.</p>
        </header>
        {SHOW_PIX_SUPPORT ? <PixSupportCard /> : null}
        <div className="grid items-stretch gap-4 lg:grid-cols-2 lg:gap-5">
        <section aria-labelledby="share-title" className="flex flex-col items-start gap-3 rounded-dialog bg-card p-6">
          <span aria-hidden className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-additive">
            <HandHeart size={24} className="text-text" />
          </span>
          <h2 id="share-title" className="text-section font-bold text-text">
            Espalhe o Sonary por aí
          </h2>
          <p className="text-track text-secondary">Contar para alguém também ajuda muito.</p>
          <div className="mt-1.5 flex w-full items-center gap-2.5 rounded-full bg-additive py-1.5 pl-4 pr-1.5">
            <Globe size={16} className="shrink-0 text-secondary" aria-hidden />
            <span className="min-w-0 flex-1 truncate text-left text-[13.5px] font-semibold text-text select-all">{SONARY_OFFICIAL_SITE_URL}</span>
            <button
              type="button"
              onClick={() =>
                void copyTextToClipboard(SONARY_OFFICIAL_SITE_URL).then((ok) => toast(ok ? 'Link do site copiado!' : 'Não foi possível copiar o link.', ok ? 'success' : 'error'))
              }
              className="press relative inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-text px-3.5 text-[13px] font-bold text-inverse after:absolute after:-inset-1 after:content-[''] hover:opacity-90"
            >
              <Copy size={15} strokeWidth={2.2} aria-hidden />
              Copiar link
            </button>
          </div>
          <Button icon={<Share2 size={18} />} pill onClick={() => void shareSite()}>
            Compartilhar
          </Button>
        </section>
        <AndroidAppCta variant="card" />
        </div>
        {/* App (transparencyFooter): 12/18 centralizado (#717171 → secondary por AA) */}
        <p className="px-2 text-center text-caption md:px-0 md:text-left leading-[18px] text-secondary">100% gratuito • Sem anúncios • Acesso livre para todos</p>
      </div>
    </div>
  );
}

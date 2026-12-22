/** "Fonte de músicas": conectar, revisar, pausar, atualizar e remover (mesmo fluxo e textos do app Android). */
import { useState, type ReactNode } from 'react';
import { ClipboardPaste, Pause, Play, Plug, RefreshCw, Repeat2, ShieldCheck, Trash2 } from 'lucide-react';
import type { ExtensionManifest, ExtensionReview, ExtensionStatus, IpcResult } from '@shared/ipc';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { TextField } from '@/components/ui/TextField';
import { useExtensionStore } from '@/stores/extensionStore';
import { toast, useUiStore } from '@/stores/uiStore';

const STATUS: Record<ExtensionStatus, { label: string; dot: string }> = {
  active: { label: 'Conectada', dot: 'bg-success' },
  loading: { label: 'Conectando…', dot: 'bg-info' },
  disabled: { label: 'Pausada', dot: 'bg-muted' },
  error: { label: 'Com problema', dot: 'bg-danger' },
  not_installed: { label: 'Não conectada', dot: 'bg-muted' },
};

const GUARANTEES = [
  'Não acessa seus arquivos, fotos nem dados do computador',
  'Só se conecta aos endereços listados abaixo',
  'O código é conferido antes de instalar e sempre que o Sonary abre',
];

type View = 'main' | 'link' | 'remove';

function SourceSummary({ manifest, version, children }: { manifest: ExtensionManifest; version: string; children?: ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span aria-hidden className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-card bg-additive">
        <Plug size={20} className="text-text" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-card font-bold break-words text-text">{manifest.name}</p>
        <p className="tabular text-caption text-secondary">{version}</p>
        {manifest.description ? <p className="mt-1 text-caption text-secondary">{manifest.description}</p> : null}
        <a href={manifest.repo} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-caption break-all text-text underline underline-offset-2">
          {manifest.repo.replace('https://', '')}
        </a>
      </div>
      {children}
    </div>
  );
}

function Hosts({ hosts }: { hosts: string[] }) {
  return (
    <div>
      <h3 className="text-caption font-semibold text-secondary">Endereços autorizados</h3>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {hosts.map((h) => (
          <li key={h} className="rounded-full bg-additive px-2.5 py-1 text-caption break-all text-text">
            {h}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function MusicSourceDialog() {
  const open = useUiStore((s) => s.sourceOpen);
  const setOpen = useUiStore((s) => s.setSourceOpen);
  const { status, installed, error: sourceError } = useExtensionStore();
  const [view, setView] = useState<View>('main');
  const [url, setUrl] = useState('');
  const [review, setReview] = useState<ExtensionReview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setView('main');
    setReview(null);
    setError(null);
    setUrl('');
  };
  const change = (next: boolean) => {
    setOpen(next);
    if (!next) reset();
  };

  async function run<T>(action: () => Promise<IpcResult<T>>, done: (value: T) => void) {
    setBusy(true);
    setError(null);
    try {
      const res = await action();
      if (res.ok) done(res.value);
      else setError(res.message);
    } finally {
      setBusy(false);
    }
  }

  const source = window.sonary.extension;
  const inspect = () => run(() => source.inspect(url), setReview);
  const install = () =>
    run(source.install, (snap) => {
      if (snap.status !== 'active') return reset();
      change(false);
      toast('Tudo pronto! Agora é só buscar e ouvir.');
    });
  const checkUpdate = () => run(source.checkUpdate, ({ hasUpdate, review: next }) => (hasUpdate ? setReview(next) : toast('Sua fonte já está na versão mais recente.')));
  const toggle = () => run(() => source.setEnabled(!installed?.enabled), (snap) => toast(snap.installed?.enabled ? 'Fonte de músicas reativada' : 'Fonte de músicas pausada'));
  const remove = () =>
    run(source.uninstall, () => {
      change(false);
      toast('Fonte removida. Suas músicas offline continuam disponíveis.', 'info');
    });
  const paste = async () => {
    const text = (await navigator.clipboard.readText().catch(() => '')).trim();
    if (text) setUrl(text);
    else setError('Nenhum link encontrado na área de transferência.');
  };

  const connecting = !review && view !== 'remove' && (!installed || view === 'link');
  let title = 'Fonte de músicas';
  let body: ReactNode;
  let footer: ReactNode = null;

  if (review) {
    title = 'Confirmar instalação';
    body = (
      <>
        <SourceSummary manifest={review.manifest} version={review.isUpdate && review.previousVersion ? `v${review.previousVersion} → v${review.manifest.version}` : `v${review.manifest.version}`} />
        <ul className="flex flex-col gap-2 rounded-card bg-additive p-3">
          {GUARANTEES.map((g) => (
            <li key={g} className="flex items-start gap-2 text-caption text-text">
              <ShieldCheck size={16} className="mt-px shrink-0 text-success" aria-hidden />
              {g}
            </li>
          ))}
        </ul>
        <Hosts hosts={review.manifest.allowedHosts} />
        {review.isReplacement ? <p className="text-caption text-text">Ela substitui a fonte atual. Faixas online das suas playlists podem ficar indisponíveis; as salvas não mudam.</p> : null}
        <p className="text-caption text-secondary">Esta fonte é mantida por terceiros. O Sonary não se responsabiliza pelo conteúdo, pela disponibilidade nem pelos direitos autorais.</p>
      </>
    );
    footer = (
      <>
        <Button onClick={reset} disabled={busy}>
          Cancelar
        </Button>
        <Button variant="primary" onClick={() => void install()} disabled={busy}>
          {busy ? 'Instalando…' : review.isUpdate ? 'Atualizar fonte' : 'Instalar e ativar'}
        </Button>
      </>
    );
  } else if (view === 'remove') {
    title = 'Remover fonte?';
    body = <p className="text-track text-secondary">Faixas online das suas playlists podem ficar indisponíveis. Músicas salvas não são afetadas.</p>;
    footer = (
      <>
        <Button onClick={() => setView('main')} disabled={busy}>
          Cancelar
        </Button>
        <Button variant="danger" onClick={() => void remove()} disabled={busy}>
          Remover fonte
        </Button>
      </>
    );
  } else if (connecting) {
    body = (
      <form
        id="source-form"
        className="flex flex-col gap-4"
        onSubmit={(ev) => {
          ev.preventDefault();
          void inspect();
        }}
      >
        <p className="text-track text-secondary">O Sonary não vem com nenhuma fonte. Para buscar e ouvir online, cole o link do GitHub da fonte que você quer usar.</p>
        <div className="flex items-end gap-2">
          <TextField label="Link da fonte" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/usuario/fonte" spellCheck={false} autoFocus className="min-w-0 flex-1" />
          <Button icon={<ClipboardPaste size={18} aria-hidden />} onClick={() => void paste()}>
            Colar
          </Button>
        </div>
      </form>
    );
    footer = (
      <>
        {installed ? <Button onClick={reset}>Voltar</Button> : null}
        <Button variant="primary" type="submit" form="source-form" disabled={busy || !url.trim()}>
          {busy ? 'Verificando…' : 'Continuar'}
        </Button>
      </>
    );
  } else if (installed) {
    const row = 'press flex min-h-[50px] w-full items-center gap-4 rounded-card px-3 text-left text-track transition-colors duration-150 ease-out-sonary hover:bg-hover disabled:opacity-40';
    body = (
      <>
        <SourceSummary manifest={installed.manifest} version={`v${installed.manifest.version}`}>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-additive px-2.5 py-1 text-caption text-text">
            <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${STATUS[status].dot}`} />
            {STATUS[status].label}
          </span>
        </SourceSummary>
        {sourceError ? <p className="text-caption text-danger">{sourceError}</p> : null}
        <Hosts hosts={installed.manifest.allowedHosts} />
        <div className="-mx-3 flex flex-col">
          <button type="button" className={row} disabled={busy} onClick={() => void toggle()}>
            {installed.enabled ? <Pause size={20} className="text-secondary" aria-hidden /> : <Play size={20} className="text-secondary" aria-hidden />}
            {installed.enabled ? 'Pausar fonte' : 'Reativar fonte'}
          </button>
          <button type="button" className={row} disabled={busy} onClick={() => void checkUpdate()}>
            <RefreshCw size={20} className="text-secondary" aria-hidden />
            Procurar atualização
          </button>
          <button type="button" className={row} disabled={busy} onClick={() => setView('link')}>
            <Repeat2 size={20} className="text-secondary" aria-hidden />
            Trocar de fonte
          </button>
          <button type="button" className={`${row} text-danger`} disabled={busy} onClick={() => setView('remove')}>
            <Trash2 size={20} aria-hidden />
            Remover fonte
          </button>
        </div>
      </>
    );
  }

  return (
    <Dialog open={open} onOpenChange={change} title={title} footer={footer ?? undefined}>
      <div className="flex flex-col gap-4 pb-2">
        {body}
        {error ? (
          <p role="alert" className="text-caption text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

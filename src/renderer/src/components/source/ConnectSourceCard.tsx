import { Plug } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { selectHasSource, useExtensionStore } from '@/stores/extensionStore';
import { useUiStore } from '@/stores/uiStore';

/** Aviso do Início enquanto não há fonte ativa. */
export function ConnectSourceCard() {
  const hasSource = useExtensionStore(selectHasSource);
  const status = useExtensionStore((s) => s.status);
  const openSource = useUiStore((s) => s.setSourceOpen);
  if (hasSource) return null;
  const [title, text, action] =
    status === 'disabled'
      ? ['Fonte de músicas pausada', 'Reative para buscar e ouvir novas músicas.', 'Ver fonte']
      : status === 'error'
        ? ['Fonte de músicas com problema', 'As músicas salvas continuam funcionando.', 'Ver fonte']
        : ['Nenhuma fonte conectada', 'Conecte para buscar e ouvir novas músicas.', 'Conectar'];
  return (
    <section aria-label="Fonte de músicas" className="flex items-center gap-4 rounded-dialog bg-card p-4 md:p-5">
      <span aria-hidden className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-additive">
        <Plug size={20} className="text-text" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-card font-bold text-text">{title}</h2>
        <p className="text-track text-secondary">{text}</p>
      </div>
      <Button variant="primary" onClick={() => openSource(true)}>
        {action}
      </Button>
    </section>
  );
}

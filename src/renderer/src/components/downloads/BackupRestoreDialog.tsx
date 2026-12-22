/**
 * Backup & Restauração (§6.11): exportar (toggle "Incluir capas personalizadas"), importar com prévia,
 * Mesclar/Substituir e "Re-enfileirar X faixas que estavam baixadas".
 */
import { Download, FileUp } from 'lucide-react';
import { useRef, useState } from 'react';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { exportBackupToFile } from '@/services/backup/exportBackup';
import { BackupValidationError, describePreview, importBackup, previewBackup, readBackupFile, type ImportMode } from '@/services/backup/importBackup';
import { enqueuePlaylistDownload } from '@/services/downloads/downloadQueue';
import type { BackupV1Type } from '@/shared/schemas/backup';
import { useStorageEstimate } from '@/hooks/useStorageEstimate';
import { toast, useUiStore } from '@/stores/uiStore';
import { PersistenceWarning } from './PersistenceWarning';

export function BackupRestoreDialog() {
  const open = useUiStore((s) => s.backupOpen);
  const setOpen = useUiStore((s) => s.setBackupOpen);
  const info = useStorageEstimate(open);
  const [includeCovers, setIncludeCovers] = useState(true);
  const [loaded, setLoaded] = useState<BackupV1Type | null>(null);
  const [errors, setErrors] = useState<string[] | null>(null);
  const [mode, setMode] = useState<ImportMode>('merge');
  const [requeue, setRequeue] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const reset = () => {
    setLoaded(null);
    setErrors(null);
    setMode('merge');
    setRequeue(false);
  };

  const doExport = async () => {
    setBusy(true);
    try {
      const { fileName } = await exportBackupToFile({ includeCovers });
      toast(`Backup "${fileName}" exportado`, 'success');
    } catch {
      toast('Não foi possível exportar o backup.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (file: File) => {
    reset();
    try {
      setLoaded(await readBackupFile(file));
    } catch (err) {
      if (err instanceof BackupValidationError) setErrors([err.message, ...err.issues]);
      else setErrors(['Não foi possível ler o arquivo.']);
    }
  };

  const doImport = async () => {
    if (!loaded) return;
    setBusy(true);
    try {
      const report = await importBackup(loaded, { mode, requeueDownloads: requeue, enqueuePlaylistDownload });
      toast(
        `Backup importado (${mode === 'merge' ? 'mesclado' : 'substituído'})${report.requeued > 0 ? ` • ${report.requeued} faixas na fila de downloads` : ''}`,
        'success'
      );
      reset();
      setOpen(false);
    } catch {
      toast('Falha ao importar o backup. Nada foi alterado.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const preview = loaded ? previewBackup(loaded) : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
      }}
      title="Backup & Restauração"
      size="md"
    >
      <div className="flex flex-col gap-6">
        <PersistenceWarning info={info} />
        <section aria-labelledby="export-title" className="flex flex-col gap-3">
          <h3 id="export-title" className="text-track font-bold text-text">
            Exportar
          </h3>
          <p className="text-caption text-secondary">Salva playlists, curtidas, histórico e buscas recentes em um arquivo JSON portátil. Músicas baixadas não entram no arquivo.</p>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-track text-text">
            <input type="checkbox" checked={includeCovers} onChange={(e) => setIncludeCovers(e.target.checked)} className="h-5 w-5 accent-brand" />
            Incluir capas personalizadas
          </label>
          <div>
            <Button variant="primary" icon={<Download size={18} />} disabled={busy} onClick={() => void doExport()}>
              Exportar backup
            </Button>
          </div>
        </section>

        <section aria-labelledby="import-title" className="flex flex-col gap-3">
          <h3 id="import-title" className="text-track font-bold text-text">
            Importar
          </h3>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void onFile(f);
            }}
          />
          <div>
            <Button icon={<FileUp size={18} />} onClick={() => fileInput.current?.click()}>
              Escolher arquivo
            </Button>
          </div>
          {errors ? (
            <div role="alert" className="rounded-card border border-danger p-3 text-caption text-danger">
              <p className="font-bold">{errors[0]}</p>
              {errors.slice(1).map((e) => (
                <p key={e} className="mt-1 font-mono text-micro">
                  {e}
                </p>
              ))}
            </div>
          ) : null}
          {loaded && preview ? (
            <div className="flex flex-col gap-3 rounded-card bg-elevated p-3">
              <p className="text-track text-text">{describePreview(preview)}</p>
              <fieldset className="flex flex-col gap-1">
                <legend className="mb-1 text-caption font-semibold text-secondary">Como importar?</legend>
                {(['merge', 'replace'] as const).map((m) => (
                  <label key={m} className="flex min-h-11 cursor-pointer items-start gap-3 text-track text-text">
                    <input type="radio" name="import-mode" value={m} checked={mode === m} onChange={() => setMode(m)} className="mt-1 h-5 w-5 accent-brand" />
                    <span>
                      <strong>{m === 'merge' ? 'Mesclar' : 'Substituir'}</strong>
                      <span className="block text-caption text-secondary">
                        {m === 'merge' ? 'Junta com o que você já tem, sem duplicar faixas.' : 'Apaga playlists, curtidas e histórico atuais e usa os do arquivo. Músicas baixadas são mantidas.'}
                      </span>
                    </span>
                  </label>
                ))}
              </fieldset>
              {preview.downloaded > 0 ? (
                <label className="flex min-h-11 cursor-pointer items-center gap-3 text-track text-text">
                  <input type="checkbox" checked={requeue} onChange={(e) => setRequeue(e.target.checked)} className="h-5 w-5 accent-brand" />
                  Re-enfileirar {preview.downloaded} faixas que estavam baixadas
                </label>
              ) : null}
              <div className="flex gap-2">
                <Button variant={mode === 'replace' ? 'brand' : 'primary'} disabled={busy} onClick={() => void doImport()}>
                  {mode === 'merge' ? 'Mesclar backup' : 'Substituir dados'}
                </Button>
                <Button variant="ghost" onClick={reset}>
                  Cancelar
                </Button>
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </Dialog>
  );
}

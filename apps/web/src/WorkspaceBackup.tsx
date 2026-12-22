import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { findBackupConflicts, restoreWorkspaceBackup, type BackupConflict, type ConflictChoice, type EditorDraft, type WorkspaceBackup as Backup } from '../../../packages/storage/src/playlists';
import { downloadBlob } from './download';
import { Choices } from './Choices';
import { t } from './i18n';
import { Icon } from './Icon';
import { allowAutomaticBackup, chooseBackupFolder, forgetBackupFolder, listFolderBackups,
  observeBackupFolder, readFolderBackup, runAutomaticBackup, setAutomaticBackup,
  supportsAutomaticBackup, supportsBackupFolder, writeFolderBackup, type BackupFolderSettings } from './backup-folder';

type Props = {
  onRestore(draft: EditorDraft | undefined, mode: 'merge' | 'replace'): void;
  result?: string;
};

function errorMessage(issue: unknown) {
  if (issue instanceof Error && issue.name === 'QuotaExceededError') {
    return t('Le stockage est plein. Libère de la place et réessaie.');
  }
  if (issue instanceof DOMException) {
    if (issue.name === 'NotFoundError') return t('Le dossier ou le fichier est introuvable. Vérifie son emplacement.');
    return t('Impossible d’accéder au dossier ou au fichier. Tu peux toujours utiliser le téléchargement ou choisir un fichier manuellement.');
  }
  return issue instanceof Error && issue.name === 'Error' ? t(issue.message) : t('Le navigateur n’a pas pu terminer cette opération.');
}

type AutomaticStatus = 'idle' | 'permission' | 'failed';
const backupDate = new Intl.DateTimeFormat('fr', { dateStyle: 'medium', timeStyle: 'short' });

export function WorkspaceBackup({ onRestore, result }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [conflicts, setConflicts] = useState<BackupConflict[]>([]);
  const [choices, setChoices] = useState<Record<string, ConflictChoice>>({});
  const [backup, setBackup] = useState<Backup>();
  const [filename, setFilename] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [device, setDevice] = useState<BackupFolderSettings>();
  const [loadingFolder, setLoadingFolder] = useState(supportsBackupFolder);
  const [automaticStatus, setAutomaticStatus] = useState<AutomaticStatus>('idle');
  const [versions, setVersions] = useState<string[]>([]);
  const [selectedVersion, setSelectedVersion] = useState('');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const running = useRef(false);
  const folder = device?.folder;

  useEffect(() => {
    if (!supportsBackupFolder) return;
    const subscription = observeBackupFolder().subscribe({
      next: saved => {
        setDevice(saved);
        setLoadingFolder(false);
      },
      error: issue => {
        setError(errorMessage(issue));
        setLoadingFolder(false);
      },
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!supportsAutomaticBackup || !device?.automatic) return;
    let active = true;
    function check() {
      if (document.visibilityState === 'hidden') return;
      void runAutomaticBackup().then(status => {
        if (active) setAutomaticStatus(status);
      }).catch(() => {
        if (active) setAutomaticStatus('failed');
      });
    }
    check();
    const timer = window.setInterval(check, 5 * 60 * 1000);
    document.addEventListener('visibilitychange', check);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [device]);

  async function run(action: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (issue) {
      setError(errorMessage(issue));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  function download() {
    void run(async () => {
      const { exportWorkspace } = await import('../../../packages/storage/src/backup');
      const archive = await exportWorkspace();
      const date = new Intl.DateTimeFormat('fr-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      downloadBlob(archive, `MyOpenFlux-${date}.mof-backup`);
    });
  }

  function chooseBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    void run(() => previewBackup(file));
  }

  async function previewBackup(file: File | Promise<File>) {
    setBackup(undefined);
    setConfirmReplace(false);
    const source = await file;
    const { importWorkspace } = await import('../../../packages/storage/src/backup');
    const imported = await importWorkspace(source);
    const found = await findBackupConflicts(imported);
    setConflicts(found);
    setChoices(Object.fromEntries(found.map(item => [item.id, 'keep-both' as ConflictChoice])));
    setBackup(imported);
    setFilename(source.name);
  }

  function resetVersions() {
    setVersions([]);
    setSelectedVersion('');
  }

  function restore(mode: 'merge' | 'replace') {
    if (!backup || (mode === 'replace' && !confirmReplace)) return;
    void run(async () => {
      const draft = await restoreWorkspaceBackup(backup, mode, choices);
      dialog.current?.close();
      onRestore(draft, mode);
    });
  }

  function reset() {
    setBackup(undefined);
    setFilename('');
    setError('');
    setNotice('');
    setConfirmReplace(false);
    resetVersions();
  }

  return <section id="workspace-backup" tabIndex={-1} aria-labelledby="backup-title">
    <div className="queue-heading">
      <h2 id="backup-title">{t('Sauvegarde de mon espace')}</h2>
      <button type="button" className="secondary playlist-import" onClick={() => dialog.current?.showModal()}>
        <Icon name="download" />{t('Sauvegarder ou restaurer')}
      </button>
    </div>
    {result && <p role="status">{result}</p>}
    <dialog ref={dialog} className="workspace-backup" aria-labelledby="backup-dialog-title"
      onClose={reset} onCancel={event => { if (busy) event.preventDefault(); }}>
      <h3 id="backup-dialog-title">{t('Sauvegarder ou restaurer')}</h3>
      <p>{t('Le fichier privé contient tes médiathèques, playlists, favoris, votes, suivis, brouillon et les médias locaux enregistrés.')}</p>
      <div className="backup-actions">
        <button type="button" disabled={busy} onClick={download}>{t('Télécharger la sauvegarde')}</button>
        <button type="button" className="secondary" disabled={busy} onClick={() => picker.current?.click()}>{t('Choisir une sauvegarde')}</button>
        <input ref={picker} type="file" accept=".mof-backup" aria-label={t('Fichier de sauvegarde')} hidden onChange={chooseBackup} />
      </div>
      {supportsBackupFolder && <section className="backup-review" aria-labelledby="backup-folder-title">
        <h4 id="backup-folder-title">{t('Dossier de sauvegarde')}</h4>
        <p>{t('Chaque sauvegarde crée un fichier privé daté dans le dossier choisi.')}</p>
        {folder && <p>{t('Dossier choisi')} <strong>{folder.name}</strong></p>}
        <div className="backup-actions">
          <button type="button" className="secondary" disabled={busy || loadingFolder} onClick={() => void run(async () => {
            if (await chooseBackupFolder()) {
              setAutomaticStatus('idle');
              resetVersions();
            }
          })}>{folder ? t('Changer de dossier') : t('Choisir un dossier')}</button>
          {folder && <>
            <button type="button" disabled={busy} onClick={() => void run(async () => {
              await writeFolderBackup(folder);
              resetVersions();
              setNotice(t('Sauvegarde enregistrée dans « {name} ».', { name: folder.name }));
            })}>{t('Sauvegarder dans le dossier')}</button>
            <button type="button" className="secondary" disabled={busy} onClick={() => void run(async () => {
              resetVersions();
              const names = await listFolderBackups(folder);
              setVersions(names);
              setSelectedVersion(names[0] ?? '');
              if (!names.length) setNotice(t('Ce dossier ne contient aucune sauvegarde.'));
            })}>{t('Voir les sauvegardes du dossier')}</button>
            <button type="button" className="secondary" disabled={busy} onClick={() => void run(async () => {
              await forgetBackupFolder();
              setAutomaticStatus('idle');
              resetVersions();
            })}>{t('Oublier ce dossier')}</button>
          </>}
        </div>
        {folder && supportsAutomaticBackup && <div className="backup-review">
          <label className="checkbox"><input type="checkbox" className="switch" checked={Boolean(device?.automatic)} disabled={busy}
            onChange={event => {
              const enabled = event.currentTarget.checked;
              void run(async () => {
                await setAutomaticBackup(folder, enabled);
                setAutomaticStatus('idle');
              });
            }} /> {t('Sauvegarde automatique quotidienne')}</label>
          <p>{t('MyOpenFlux vérifie si une sauvegarde est due quand ton espace personnel est ouvert et visible.')}</p>
          {device?.lastAutomatic !== undefined &&
            <p>{t('Dernière sauvegarde automatique réussie ·')} {backupDate.format(device.lastAutomatic)}</p>}
          {device?.automatic && automaticStatus === 'permission' && <p role="status">{t('Sauvegarde en attente. Autorise à nouveau l’accès au dossier.')}</p>}
          {device?.automatic && automaticStatus === 'failed' && <p role="status">{t('La sauvegarde automatique a échoué. Vérifie que le dossier est accessible.')}</p>}
          {device?.automatic && automaticStatus !== 'idle' &&
            <button type="button" className="secondary" disabled={busy} onClick={() => void run(async () => {
              await allowAutomaticBackup(folder);
              setAutomaticStatus(await runAutomaticBackup());
            })}>{t('Réessayer la sauvegarde automatique')}</button>}
        </div>}
        {folder && versions.length > 0 && <div className="backup-actions">
          <label>{t('Version à ouvrir')}<select value={selectedVersion} disabled={busy}
            onChange={event => setSelectedVersion(event.currentTarget.value)}>
            {versions.map(name => <option key={name}>{name}</option>)}
          </select></label>
          <button type="button" disabled={busy} onClick={() => void run(() =>
            previewBackup(readFolderBackup(folder, selectedVersion)))}>{t('Ouvrir cette sauvegarde')}</button>
        </div>}
      </section>}
      {backup && <div className="backup-review">
        <h4>{filename}</h4>
        <ul>
          <li>{backup.libraries.length} {t('médiathèque(s) personnalisée(s) et')} {backup.playlists.length} {t('playlist(s)')}</li>
          {backup.smartPlaylists.length > 0 && <li>{backup.smartPlaylists.length} {t('playlist(s) intelligente(s)')}</li>}
          {backup.history.length > 0 && <li>{backup.history.length} {t('lecture(s) dans l’historique')}</li>}
          <li>{backup.follows.length} {t('suivi(s),')} {backup.watchLater.length} {t('média(s) à regarder plus tard')}</li>
        </ul>
        <p>{t('La fusion ajoute le contenu manquant et conserve les versions déjà enregistrées ici.')}</p>
        {conflicts.length > 0 && <fieldset className="backup-conflicts">
          <legend>{t('{count, plural, one {# playlist existe déjà avec un contenu différent} other {# playlists existent déjà avec un contenu différent}}', { count: conflicts.length })}</legend>
          <p>{t('Choisis ce que la fusion fait de chacune. Par défaut, les deux versions sont conservées.')}</p>
          {conflicts.map(item => <Choices key={item.id} legend={item.name} value={choices[item.id] ?? 'keep-both'} disabled={busy}
            onChange={value => setChoices(current => ({ ...current, [item.id]: value as ConflictChoice }))} options={[
              { value: 'keep-both', label: t('Garder les deux'), icon: 'copy' },
              { value: 'keep-local', label: t('Garder celle d’ici'), icon: 'device' },
              { value: 'use-backup', label: t('Remplacer par celle de la sauvegarde'), icon: 'download' }]} />)}
        </fieldset>}
        <div className="backup-actions">
          <button type="button" disabled={busy} onClick={() => restore('merge')}>{t('Fusionner')}</button>
          {!confirmReplace && <button type="button" className="secondary" disabled={busy}
            onClick={() => setConfirmReplace(true)}>{t('Remplacer mon espace')}</button>}
        </div>
        {confirmReplace && <div className="backup-review">
          <p>{t('Le remplacement supprime l’espace enregistré dans ce navigateur et charge cette sauvegarde.')}</p>
          <div className="backup-actions">
            <button type="button" disabled={busy} onClick={() => restore('replace')}>{t('Confirmer le remplacement')}</button>
            <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmReplace(false)}>{t('Annuler le remplacement')}</button>
          </div>
        </div>}
      </div>}
      {busy && <p role="status">{t('Opération en cours…')}</p>}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      <p><button type="button" className="secondary" disabled={busy} onClick={() => dialog.current?.close()}>{t('Fermer')}</button></p>
    </dialog>
  </section>;
}

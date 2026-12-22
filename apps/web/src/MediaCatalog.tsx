import { useEffect, useState, type FormEvent } from 'react';
import { liveQuery } from 'dexie';
import { searchText, sourceLabel } from '../../../packages/storage/src/media-selection';
import type { Media } from '../../../packages/player/src/media';
import {
  archiveCatalogMedia, editCatalogMedia, listCatalog, type CatalogMedia as Item,
} from '../../../packages/storage/src/playlists';
import { t } from './i18n';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { MediaThumb } from './Thumb';

export function MediaCatalog({ onAdd }: { onAdd(media: Media): void }) {
  const [open, setOpen] = useState(false);
  return (
    <section aria-labelledby="catalog-title">
      <div className="queue-heading">
        <h2 id="catalog-title">{t('Catalogue de médias')}</h2>
        <button type="button" className="secondary playlist-import" aria-expanded={open}
          onClick={() => setOpen(value => !value)}><Icon name="library" />{open ? t('Fermer le catalogue') : t('Ouvrir le catalogue')}</button>
      </div>
      {open && <CatalogContents onAdd={items => items.forEach(onAdd)} />}
    </section>
  );
}

export function CatalogContents({ onAdd, picker = false }: { onAdd(media: Media[]): void; picker?: boolean }) {
  const [items, setItems] = useState<Item[]>();
  const [query, setQuery] = useState('');
  const [selection, setSelection] = useState<Set<string>>(() => new Set());
  const [archived, setArchived] = useState(false);
  const [editing, setEditing] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const subscription = liveQuery(listCatalog).subscribe({
      next: setItems,
      error: () => setError(t('Impossible de charger le catalogue dans ce navigateur.')),
    });
    return () => subscription.unsubscribe();
  }, []);

  const search = searchText(query.trim());
  const filtered = items?.filter(item => item.archived === archived &&
    searchText([item.media.title, t(sourceLabel(item.media)), item.description, ...item.tags].join(' ')).includes(search));
  filtered?.sort((a, b) => a.media.title.localeCompare(b.media.title, 'fr'));

  if (picker) {
    const active = new Map(items?.filter(item => !item.archived).map(item => [item.key, item.media]));
    const selected = [...selection].flatMap(key => {
      const media = active.get(key);
      return media ? [media] : [];
    });
    function insert(media: Media[]) {
      onAdd(media);
      setMessage(media.length === 1 ? t('« {title} » ajouté à la file.', { title: media[0].title }) : t('{length} médias ajoutés à la file.', { length: media.length }));
    }
    return <div className="studio-picker">
      <label>{t('Chercher un média')}
        <input type="search" value={query} onChange={event => setQuery(event.currentTarget.value)} />
      </label>
      {error && <p role="alert">{error}</p>}
      {items && filtered?.length === 0 && <p>{query ? t('Aucun résultat.') : t('Ajoute un lien ou un fichier pour commencer.')}</p>}
      {!!filtered?.length && <ul aria-label={t('Médias à ajouter')}>
        {filtered.map(item => <li key={item.key}>
          <label className="checkbox" title={item.media.title}>
            <input type="checkbox" checked={selection.has(item.key)} aria-label={t('Sélectionner {title}', { title: item.media.title })}
              onChange={event => {
                const checked = event.currentTarget.checked;
                setSelection(previous => {
                  const next = new Set(previous);
                  if (checked) next.add(item.key);
                  else next.delete(item.key);
                  return next;
                });
              }} />
            <MediaThumb media={item.media} seed={item.key} />
            <span>{item.media.title}<small>{t(sourceLabel(item.media))}</small></span>
          </label>
          <IconButton icon="plus" label={t('Insérer : {title}', { title: item.media.title })} tip={t('Insérer')} onClick={() => insert([item.media])} />
        </li>)}
      </ul>}
      {selected.length > 0 && <div className="controls">
        <button type="button" onClick={() => {
          insert(selected);
          setSelection(new Set());
        }}>{t('Insérer la sélection (')}{selected.length})</button>
      </div>}
      <p className="playlist-message" aria-live="polite">{message}</p>
    </div>;
  }

  async function change(action: () => Promise<void>, success: string) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await action();
      setEditing(undefined);
      setMessage(success);
    } catch (issue) {
      setError(issue instanceof Error ? t(issue.message) : t('La modification n’a pas pu être enregistrée.'));
    } finally {
      setBusy(false);
    }
  }

  function edit(event: FormEvent<HTMLFormElement>, item: Item) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const title = String(data.get('title') ?? '');
    const description = String(data.get('description') ?? '').trim();
    const tags = [...new Set(String(data.get('tags') ?? '').split(',').map(tag => tag.trim()).filter(Boolean))];
    void change(() => editCatalogMedia(item.key, title, description, tags), t('Fiche enregistrée.'));
  }

  return <>
    <div className="catalog-tools">
      <label>{t('Rechercher dans le catalogue')}
        <input type="search" value={query} onChange={event => setQuery(event.currentTarget.value)} />
      </label>
      <IconButton icon="archive" label={t('Médias archivés')} tip={t('Médias archivés')} aria-pressed={archived} onClick={() => {
        setArchived(value => !value);
        setEditing(undefined);
      }} />
    </div>
    {items && filtered?.length === 0 && <p>{query ? t('Aucun résultat.') : archived ? t('Aucun média archivé.') : t('Ajoute un lien ou un fichier dans la file pour commencer.')}</p>}
    {!!filtered?.length && <ul className="catalog-list" aria-label={t('Médias du catalogue')}>
      {filtered.map(item => <li key={item.key}>
        <MediaThumb media={item.media} seed={item.key} />
        <div className="catalog-text"><h3>{item.media.title}</h3>
          <small>{t(sourceLabel(item.media))}</small></div>
        {item.description && <p>{item.description}</p>}
        {item.tags.length > 0 && <ul className="catalog-tags" aria-label={t('Tags')}>
          {item.tags.map(tag => <li key={tag}>{tag}</li>)}
        </ul>}
        {editing === item.key ? <form className="catalog-form" onSubmit={event => edit(event, item)}>
          <label>{t('Titre dans le catalogue')}<input name="title" defaultValue={item.media.title} required maxLength={500} /></label>
          <label>{t('Description privée')}<textarea name="description" rows={3} defaultValue={item.description} maxLength={2000} /></label>
          <label>{t('Tags séparés par des virgules')}<input name="tags" defaultValue={item.tags.join(', ')} maxLength={850} /></label>
          <div className="controls">
            <button type="submit" disabled={busy}>{t('Enregistrer la fiche')}</button>
            <button type="button" className="secondary" disabled={busy} onClick={() => setEditing(undefined)}>{t('Annuler')}</button>
          </div>
        </form> : <div className="catalog-actions">
          {!item.archived && <>
            <IconButton icon="plus" label={t('Ajouter à la file : {title}', { title: item.media.title })} tip={t('Ajouter à la file')} onClick={() => {
              onAdd([item.media]);
              setMessage(t('« {title} » ajouté à la file.', { title: item.media.title }));
            }} />
            <IconButton icon="pencil" disabled={busy} label={t('Modifier la fiche : {title}', { title: item.media.title })} tip={t('Modifier')}
              onClick={() => setEditing(item.key)} />
          </>}
          <IconButton icon={item.archived ? 'history' : 'archive'} disabled={busy} tip={item.archived ? t('Restaurer') : t('Archiver')}
            label={t('{value} : {title}', { value: item.archived ? t('Restaurer') : t('Archiver'), title: item.media.title })}
            onClick={() => void change(() => archiveCatalogMedia(item.key, !item.archived), item.archived ? t('Média restauré.') : t('Média archivé.'))} />
        </div>}
      </li>)}
    </ul>}
    {error && <p role="alert">{error}</p>}
    <p className="playlist-message" aria-live="polite">{message}</p>
  </>;
}

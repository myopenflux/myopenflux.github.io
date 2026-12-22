import { useEffect, useRef, useState, type FormEvent } from 'react';
import { inspectMediaLink, fetchVimeoTitle } from './media-intake';
import type { Media } from '../../../packages/player/src/media';
import { t } from './i18n';
import { Icon } from './Icon';
import type { IncomingLink } from './incoming-link';

type Kind = 'audio' | 'video';
type Suggestion = Awaited<ReturnType<typeof fetchVimeoTitle>>;

export function AddMedia({ onAdd, incoming }: { onAdd(media: Media): void; incoming?: IncomingLink }) {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<Kind>();
  const [error, setError] = useState('');
  const [lookup, setLookup] = useState<'pending' | 'unavailable'>();
  const [suggestion, setSuggestion] = useState<Suggestion>();
  const request = useRef<AbortController | null>(null);
  const submit = useRef<HTMLButtonElement>(null);
  const [received, setReceived] = useState(false);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!incoming) return;
    request.current?.abort();
    request.current = null;
    setUrl(incoming.url);
    setTitle(incoming.title);
    setKind(undefined);
    setError('');
    setLookup(undefined);
    setSuggestion(undefined);
    setReceived(true);
    requestAnimationFrame(() => submit.current?.focus());
  }, [incoming]);

  let link: ReturnType<typeof inspectMediaLink> | undefined;
  let linkError = '';
  if (url.trim()) {
    try {
      link = inspectMediaLink(url, kind);
    } catch (issue) {
      linkError = issue instanceof Error ? t(issue.message) : t('Ce lien ne peut pas être ajouté.');
    }
  }

  function resetLookup() {
    request.current?.abort();
    request.current = null;
    setLookup(undefined);
    setSuggestion(undefined);
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!link?.source) {
      setError(link?.unsupported ? t('Pour {unsupported}, utilise un lien direct vers un fichier audio ou vidéo.', { unsupported: link.unsupported })
        : linkError || t('Colle un lien vers un média.'));
      return;
    }
    onAdd({ ...link.source, title: title.trim() || link.title, id: crypto.randomUUID() });
    setUrl('');
    setTitle('');
    setKind(undefined);
    setError('');
    setReceived(false);
    resetLookup();
  }

  async function lookupTitle(canonicalUrl: string) {
    resetLookup();
    const controller = new AbortController();
    request.current = controller;
    setLookup('pending');
    try {
      const result = await fetchVimeoTitle(canonicalUrl, controller.signal);
      if (request.current !== controller) return;
      setSuggestion(result);
      setLookup(undefined);
    } catch {
      if (request.current === controller) setLookup('unavailable');
    }
  }

  const source = link?.source;
  return <form className="media-intake" onSubmit={add} aria-label={t('Ajouter un média')}>
    <div className="fields">
      <label>{t('Lien du média')}<input name="url" type="url" value={url} placeholder={t('Adresse du média ou de la publication')} required
        onChange={event => {
          setUrl(event.currentTarget.value);
          setReceived(false);
          setError('');
          resetLookup();
        }} /></label>
      {url.trim() && <label>{t('Titre facultatif')}<input name="title" type="text" maxLength={160} value={title}
        placeholder={link?.title} onChange={event => setTitle(event.currentTarget.value)} /></label>}
      {url.trim() && (!source || source.source === 'native' || source.source === 'drive') && <label>{source?.source === 'drive' ? t('Type de fichier Drive') : t('Type de lien direct')}
        <select name="kind" value={kind ?? 'auto'} onChange={event => {
          const value = event.currentTarget.value;
          setKind(value === 'audio' || value === 'video' ? value : undefined);
        }}>
          <option value="auto">{t('Automatique')}</option><option value="video">{t('Vidéo')}</option><option value="audio">{t('Audio')}</option>
        </select>
      </label>}
    </div>
    {source && <p className="media-source-hint" aria-live="polite">
      <strong>{link?.hint}</strong>
      {source.source === 'native' && ' · ' + (source.kind === 'audio' ? t('Lecture en audio') : t('Lecture en vidéo'))}
    </p>}
    {link?.unsupported && <p>
      {t('Cette page')} {link.unsupported} {t('s’ouvre sur le site d’origine.')}
      {' '}<a href={link.url} target="_blank" rel="noopener noreferrer">{t('Ouvrir à la source')}</a>
    </p>}
    {received && !error && (linkError ? <p role="alert">{linkError}</p>
      : source?.source === 'native' && !link?.detected && !link?.dropbox && <p role="alert">{t('Aucun média reconnu à cette adresse. Vérifie le lien avant de l’ajouter.')}</p>)}
    {error && <p role="alert">{error}</p>}
    {source?.source === 'vimeo' && <div className="media-title-lookup">
      <button type="button" className="secondary" disabled={lookup === 'pending'}
        onClick={() => void lookupTitle(source.url)}>{lookup === 'pending' ? t('Recherche du titre…') : t('Récupérer le titre Vimeo')}</button>
      {lookup === 'unavailable' && <p aria-live="polite">{t('Titre indisponible. Tu peux indiquer le tien et ajouter la vidéo.')}</p>}
      {suggestion && <div className="media-title-suggestion">
        <p><strong>{suggestion.title}</strong>{suggestion.credit && <small>{suggestion.credit}</small>}</p>
        <button type="button" className="secondary" onClick={() => setTitle(suggestion.title)}>{t('Utiliser ce titre')}</button>
      </div>}
    </div>}
    <button ref={submit} type="submit"><Icon name="plus" />{t('Ajouter à la file')}</button>
  </form>;
}

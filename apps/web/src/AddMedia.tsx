import { useEffect, useRef, useState, type FormEvent } from 'react';
import { inspectMediaLink, fetchVimeoTitle } from './media-intake';
import type { Media } from '../../../packages/player/src/media';
import { getLocale, t } from './i18n';
import { Choices } from './Choices';
import { Icon } from './Icon';
import type { IncomingLink } from './incoming-link';
import { isSearchText, pageSiteNames, parsePageLink, resolvePageLink, searchAddress, searchSites, type PageLink } from './page-link';

type Kind = 'audio' | 'video';
type PageMedia = Awaited<ReturnType<typeof resolvePageLink>>;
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
  const [reading, setReading] = useState(false);
  const [episodes, setEpisodes] = useState<PageMedia>();
  const [chosen, setChosen] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef(0);
  useEffect(() => () => { latest.current++; request.current?.abort(); }, []);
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
    clearPage();
    setReceived(true);
    requestAnimationFrame(() => submit.current?.focus());
  }, [incoming]);

  let link: ReturnType<typeof inspectMediaLink> | undefined;
  let linkError = '';
  const searching = isSearchText(url);
  const pageLink = parsePageLink(url);
  if (url.trim() && !searching && !pageLink) {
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

  function clearPage() {
    latest.current++;
    setReading(false);
    setEpisodes(undefined);
    setChosen([]);
    setNotice('');
  }

  function clearForm() {
    setUrl('');
    setTitle('');
    setKind(undefined);
    setError('');
    setReceived(false);
    resetLookup();
    clearPage();
  }

  function addOne(media: Media) {
    onAdd(media);
    clearForm();
    setNotice(t('Ajouté : {title}', { title: media.title }));
  }

  async function readPage(target: PageLink) {
    resetLookup();
    clearPage();
    setError('');
    const turn = latest.current;
    const controller = new AbortController();
    request.current = controller;
    setReading(true);
    try {
      const page = await resolvePageLink(target, controller.signal);
      if (latest.current !== turn) return;
      if (page.entries.length === 1) addOne(page.entries[0].media);
      else setEpisodes(page);
    } catch (issue) {
      if (latest.current === turn) setError(issue instanceof Error ? issue.message : t('Ce lien ne peut pas être ajouté.'));
    } finally {
      if (latest.current === turn) setReading(false);
    }
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reading) return;
    if (episodes) {
      const picked = episodes.entries.map(entry => entry.media).filter(media => chosen.includes(media.id));
      for (const media of picked) onAdd(media);
      clearForm();
      setNotice(picked.length === 1 ? t('Ajouté : {title}', { title: picked[0].title }) : t('{count} épisodes ajoutés', { count: picked.length }));
      return;
    }
    if (pageLink) return void readPage(pageLink);
    if (searching) {
      setError(t('Choisis un site ci-dessous pour lancer ta recherche.'));
      return;
    }
    if (!link?.source) {
      setError(link?.unsupported ? t('Pour {unsupported}, utilise un lien direct vers un fichier audio ou vidéo.', { unsupported: link.unsupported })
        : linkError || t('Colle un lien vers un média.'));
      return;
    }
    addOne({ ...link.source, title: title.trim() || link.title, id: crypto.randomUUID() });
  }

  // Le presse-papiers peut contenir n'importe quoi : seul un lien web est repris, le reste n'est ni affiché ni gardé.
  async function paste() {
    clearPage();
    setError('');
    const turn = latest.current;
    let text: string;
    try {
      text = (await navigator.clipboard.readText()).trim();
    } catch {
      if (latest.current !== turn) return;
      setError(t('Le navigateur n’a pas donné accès au presse-papiers. Colle le lien dans le champ.'));
      input.current?.focus();
      return;
    }
    if (latest.current !== turn) return;
    if (!/^https?:\/\/\S+$/i.test(text) || text.length > 4000) {
      setError(t('Aucun lien dans le presse-papiers. Copie l’adresse d’une page, puis réessaie.'));
      return;
    }
    resetLookup();
    setTitle('');
    setKind(undefined);
    setUrl(text);
    const target = parsePageLink(text);
    if (target) return readPage(target);
    try {
      const found = inspectMediaLink(text);
      if (found.source && (found.source.source !== 'native' || found.detected || found.dropbox)) {
        addOne({ ...found.source, title: found.title, id: crypto.randomUUID() });
        return;
      }
    } catch {
      // Le message précis s'affiche sous le champ, comme pour un lien reçu du favori.
    }
    setReceived(true);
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
      <div className="link-row">
        <label>{t('Lien du média')}<input ref={input} name="url" type="text" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          value={url} placeholder={t('Colle un lien ou tape un nom')} required
          onChange={event => {
            setUrl(event.currentTarget.value);
            setReceived(false);
            setError('');
            resetLookup();
            clearPage();
          }} /></label>
        {typeof navigator.clipboard?.readText === 'function' && <button type="button" className="secondary" disabled={reading} onClick={() => void paste()}><Icon name="paste" />{t('Coller')}</button>}
      </div>
      {url.trim() && !searching && !pageLink && <label>{t('Titre facultatif')}<input name="title" type="text" maxLength={160} value={title}
        placeholder={link?.title} onChange={event => setTitle(event.currentTarget.value)} /></label>}
      {url.trim() && !searching && !pageLink && (!source || source.source === 'native' || source.source === 'drive') && <Choices
        legend={source?.source === 'drive' ? t('Type de fichier Drive') : t('Type de lien direct')} value={kind ?? 'auto'}
        onChange={value => setKind(value === 'audio' || value === 'video' ? value : undefined)}
        options={[{ value: 'auto', label: t('Automatique'), icon: 'sparkles' }, { value: 'video', label: t('Vidéo'), icon: 'film' }, { value: 'audio', label: t('Audio'), icon: 'music' }]} />}
    </div>
    {pageLink && !episodes && <p className="media-source-hint" aria-live="polite"><strong>{reading ? t('Lecture de la page…') : t('Page {site}', { site: pageSiteNames[pageLink.site] })}</strong></p>}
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
    {episodes && <fieldset className="page-episodes">
      <legend>{episodes.title || t('Épisodes')}</legend>
      {episodes.entries.map(({ media, date }) => <label key={media.id}>
        <input type="checkbox" checked={chosen.includes(media.id)} onChange={event => {
          const { checked } = event.currentTarget;
          setChosen(ids => checked ? [...ids, media.id] : ids.filter(id => id !== media.id));
        }} />
        <span>{media.title}{date && <small>{new Date(date).toLocaleDateString(getLocale())}</small>}</span>
      </label>)}
    </fieldset>}
    <button ref={submit} type="submit" disabled={reading || Boolean(episodes && !chosen.length)}><Icon name="plus" />{t('Ajouter à la file')}</button>
    <p className="add-notice" aria-live="polite">{notice}</p>
    {!episodes && <nav className="search-sites" aria-label={t('Où chercher ?')}>
      <span aria-hidden="true">{t('Où chercher ?')}</span>
      {searchSites.map(site => <a key={site.name} href={searchAddress(site, url)} target="_blank" rel="noopener noreferrer"><Icon name={site.icon} />{site.name}</a>)}
    </nav>}
  </form>;
}

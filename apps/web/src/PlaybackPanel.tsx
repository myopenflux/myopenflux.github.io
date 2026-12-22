import type { Ref } from 'react';
import { formatPosition } from '../../../packages/player/src/media';
import { socialSourceNames } from '../../../packages/player/src/social-link';
import { dropboxFileUrl, isDropboxFileLink } from '../../../packages/player/src/dropbox';
import { primaryPlaybackAction } from './playback-controls';
import { DrivePreview } from './DrivePreview';
import { PeerTubePlayer } from './PeerTubePlayer';
import { Icon } from './Icon';
import type { createPlayer } from '../../../packages/player/src/controller';
import { t } from './i18n';

type Player = ReturnType<typeof createPlayer>;
type Props = {
  player: Player;
  queue: ReturnType<Player['getSnapshot']>;
  host: Ref<HTMLDivElement>;
  chooseFile?(id: string): void;
  showNavigation?: boolean;
  resumeAt?: number;
  onResume?(seconds: number): void;
};

export function PlaybackPanel({ player, queue, host, chooseFile, showNavigation = true, resumeAt, onResume }: Props) {
  const current = queue.entries[queue.index];
  const external = current?.source === 'social' ? current : undefined;
  const peertube = external?.provider === 'peertube' ? external : undefined;
  const drive = current?.source === 'drive' ? current : undefined;
  const unavailable = queue.state === 'unavailable' || queue.state === 'queue-exhausted';
  const primary = primaryPlaybackAction(player, queue, chooseFile);
  const nativeUrl = current?.source === 'native' ? new URL(current.url) : undefined;
  const dropbox = nativeUrl && isDropboxFileLink(nativeUrl);
  const status = drive ? t('Utilise les commandes de Drive pour la lecture, puis clique sur Suivant pour reprendre la playlist.')
    : peertube ? t('À la fin de la vidéo, clique sur Suivant.')
    : external ? t('Cette publication s’ouvre sur le site d’origine.') : unavailable
    ? current?.source === 'local' && !current.file ? t('Rattache le fichier local pour le lire.')
    : queue.reason === 'restricted' ? current?.source === 'vimeo'
      ? t('Vimeo limite l’accès à cette vidéo ou interdit sa lecture intégrée.')
      : current?.source === 'tiktok' ? t('TikTok interdit la lecture intégrée de cette vidéo.')
      : t('L’auteur a désactivé la lecture intégrée de cette vidéo.')
      : queue.reason === 'missing' ? t('Cette vidéo est privée ou a été retirée.')
      : queue.reason === 'permission' && current?.source === 'vimeo' ? t('Cette vidéo Vimeo nécessite une autorisation ou un mot de passe.')
      : queue.reason === 'offline' ? t('Connexion indisponible. Réessaie une fois en ligne.')
      : dropbox ? t('Ce fichier Dropbox ne peut pas être lu ici. Vérifie que le lien donne accès au fichier.')
      : current?.source === 'local' ? t('Ce fichier ne peut pas être lu dans ce navigateur.')
      : t('Impossible de lire ce média ici. Vérifie le lien ou passe au média suivant.')
    : queue.state === 'blocked-autoplay' ? t('La lecture automatique n’a pas démarré. Clique sur Lire ou utilise le bouton du lecteur.')
    : queue.state === 'loading' ? t('Chargement du lecteur…')
    : queue.state === 'queue-ended' ? t('Fin de la file.')
    : queue.state === 'ended' ? t('Média terminé.')
    : '';
  return (
    <>
      {current && <h2 className="current-title">{current.title}</h2>}
        <div ref={host} className="media-host" />
        {drive && <DrivePreview key={drive.id} url={drive.url} title={drive.title} />}
        {peertube && <PeerTubePlayer key={peertube.id} url={peertube.url} title={peertube.title} />}
        <p role="status">{status}</p>
        {queue.entries.length > 0 && (
          <div className="controls">
            {showNavigation && <button type="button" className="secondary" disabled={queue.index <= 0}
              onClick={() => player.dispatch({ type: 'previous', requestPlay: true })}><Icon name="previous" filled /><span className="control-label">{t('Précédent')}</span></button>}
            {external ? <a href={external.url} target="_blank" rel="noopener noreferrer">
              {t('Ouvrir sur')} {socialSourceNames[external.provider]}
            </a> : drive ? <a href={drive.url} target="_blank" rel="noopener noreferrer">{t('Ouvrir dans Google Drive')}</a>
              : <button type="button" className="primary-control" disabled={primary.disabled} onClick={primary.run}>
                <Icon name={primary.kind} filled={primary.kind === 'play' || primary.kind === 'pause'} />{primary.label}</button>}
            {onResume && resumeAt && !queue.confirmed && !unavailable && current &&
              (queue.state === 'ready' || queue.state === 'paused' || queue.state === 'blocked-autoplay') ?
              <button type="button" className="secondary" onClick={() => onResume(resumeAt)}>{t('Reprendre à')} {formatPosition(resumeAt)}</button> : null}
            {showNavigation && <button type="button" className="secondary" disabled={!current || (queue.index >= queue.entries.length - 1 && queue.prefs.repeat !== 'all')}
              onClick={() => player.dispatch({ type: 'next', requestPlay: true })}><span className="control-label">{t('Suivant')}</span><Icon name="next" filled /></button>}
            {current && current.source !== 'local' && !external && (unavailable || queue.state === 'blocked-autoplay') &&
              <a href={dropbox && nativeUrl ? dropboxFileUrl(nativeUrl, 'preview') : current.url} target="_blank" rel="noopener noreferrer">
                {dropbox ? t('Ouvrir dans Dropbox') : t('Ouvrir à la source')}
              </a>}
          </div>
        )}
    </>
  );
}

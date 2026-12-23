import type { ReactNode, Ref } from 'react';
import { formatPosition } from '../../../packages/player/src/media';
import { socialSourceNames } from '../../../packages/player/src/social-link';
import { dropboxFileUrl, isDropboxFileLink } from '../../../packages/player/src/dropbox';
import { primaryPlaybackAction } from './playback-controls';
import { DrivePreview } from './DrivePreview';
import { PeerTubePlayer } from './PeerTubePlayer';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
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
  /** Lecteur Drive ou PeerTube ouvert ou fermé : il n'a pas d'autres commandes que les siennes. */
  onEmbed?(open: boolean): void;
  // Commandes propres à l'espace de travail, absentes du lecteur intégré à un site.
  start?: ReactNode;
  shuffle?: ReactNode;
  repeat?: ReactNode;
  end?: ReactNode;
  note?: ReactNode;
};

export function PlaybackPanel({ player, queue, host, chooseFile, showNavigation = true, resumeAt, onResume, onEmbed, start, shuffle, repeat, end, note }: Props) {
  const current = queue.entries[queue.index];
  const external = current?.source === 'social' ? current : undefined;
  const peertube = external?.provider === 'peertube' ? external : undefined;
  const drive = current?.source === 'drive' ? current : undefined;
  const unavailable = queue.state === 'unavailable' || queue.state === 'queue-exhausted';
  const primary = primaryPlaybackAction(player, queue, chooseFile);
  const nativeUrl = current?.source === 'native' ? new URL(current.url) : undefined;
  const dropbox = nativeUrl && isDropboxFileLink(nativeUrl);
  const canResume = Boolean(onResume && resumeAt && !queue.confirmed && !unavailable && current &&
    (queue.state === 'ready' || queue.state === 'paused' || queue.state === 'blocked-autoplay'));
  const sourceUrl = current && current.source !== 'local' && !external && (unavailable || queue.state === 'blocked-autoplay')
    ? dropbox && nativeUrl ? dropboxFileUrl(nativeUrl, 'preview') : current.url : undefined;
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
    : queue.state === 'loading' ? queue.reason === 'slow' ? t('Le lecteur met du temps à répondre…') : t('Chargement du lecteur…')
    : queue.state === 'queue-ended' ? t('Fin de la file.')
    : queue.state === 'ended' ? t('Média terminé.')
    : '';
  return (
    <>
      {current && <h2 className="current-title">{current.title}</h2>}
        <div ref={host} className="media-host" />
        {drive && <DrivePreview key={drive.id} url={drive.url} title={drive.title} onOpen={onEmbed} />}
        {peertube && <PeerTubePlayer key={peertube.id} url={peertube.url} title={peertube.title} onOpen={onEmbed} />}
        <p role="status">{status}</p>
        {queue.entries.length > 0 && <div className="player-bar controls">
          <div className="player-side">{start}</div>
          <div className="player-transport">
            {shuffle}
            {showNavigation && <IconButton icon="previous" filled className="player-step" label={t('Précédent')} tip={t('Précédent')}
              disabled={queue.index <= 0} onClick={() => player.dispatch({ type: 'previous', requestPlay: true })} />}
            {external ? <a className="player-link" href={external.url} target="_blank" rel="noopener noreferrer">
              <Icon name="external" />{t('Ouvrir sur')} {socialSourceNames[external.provider]}
            </a> : drive ? <a className="player-link" href={drive.url} target="_blank" rel="noopener noreferrer"><Icon name="external" />{t('Ouvrir dans Google Drive')}</a>
              : primary.kind === 'attach' ? <button type="button" className="player-link" onClick={primary.run}><Icon name="attach" />{primary.label}</button>
              : <IconButton icon={primary.kind} filled={primary.kind !== 'retry'} className="player-main" label={primary.label} tip={primary.label}
                disabled={primary.disabled} onClick={primary.run} />}
            {showNavigation && <IconButton icon="next" filled className="player-step" label={t('Suivant')} tip={t('Suivant')}
              disabled={!current || (queue.index >= queue.entries.length - 1 && queue.prefs.repeat !== 'all')}
              onClick={() => player.dispatch({ type: 'next', requestPlay: true })} />}
            {repeat}
          </div>
          <div className="player-side player-side-end">{end}</div>
        </div>}
        {(canResume || sourceUrl) && <div className="player-extra">
          {canResume && <button type="button" className="secondary" onClick={() => onResume!(resumeAt!)}><Icon name="history" />{t('Reprendre à')} {formatPosition(resumeAt!)}</button>}
          {sourceUrl && <a href={sourceUrl} target="_blank" rel="noopener noreferrer"><Icon name="external" />{dropbox ? t('Ouvrir dans Dropbox') : t('Ouvrir à la source')}</a>}
        </div>}
        {note}
    </>
  );
}

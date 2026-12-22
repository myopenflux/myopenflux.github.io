import { useEffect, useRef, useState } from 'react';
import { liveQuery } from 'dexie';
import type { Media } from '../../../packages/player/src/media';
import {
  mediaPreferences, setFavorite, setMediaVote, type MediaPreference, type Vote,
} from '../../../packages/storage/src/playlists';
import { IconButton } from './IconButton';
import { t } from './i18n';

export function useMediaPreferences() {
  const [records, setRecords] = useState<MediaPreference[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const writing = useRef(false);

  useEffect(() => {
    const subscription = liveQuery(mediaPreferences).subscribe({
      next: setRecords,
      error: () => setError(t('Les favoris et les votes sont inaccessibles dans ce navigateur.')),
    });
    return () => subscription.unsubscribe();
  }, []);

  async function change(operation: () => Promise<void>, success: string) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await operation();
      setMessage(success);
    } catch (issue) {
      setError(issue instanceof Error && issue.name === 'QuotaExceededError'
        ? t('L’espace de stockage du navigateur est plein.')
        : issue instanceof Error && issue.name === 'Error' ? t(issue.message)
        : t('Impossible d’enregistrer cette préférence.'));
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  return {
    ready: records !== undefined,
    byKey: new Map(records?.map(record => [record.key, record])),
    favorites: records?.flatMap(record => record.favorite ? [{ ...record.favorite, key: record.key }] : [])
      .sort((a, b) => b.savedAt - a.savedAt),
    busy,
    error,
    message,
    changeFavorite(media: Media, saved: boolean) {
      return change(() => setFavorite(media, saved), saved ? t('Média ajouté aux favoris.') : t('Média retiré des favoris.'));
    },
    changeVote(media: Media, vote: Vote) {
      return change(() => setMediaVote(media, vote), vote === 0 ? t('Vote retiré.') : t('Vote personnel enregistré.'));
    },
  };
}

export function PersonalVote({ vote, disabled, onVote }: {
  vote: Vote;
  disabled: boolean;
  onVote(vote: Vote): void;
}) {
  return (
    <div className="personal-vote" role="group" aria-label={t('Vote personnel')}>
      <IconButton icon="like" label={t('J’aime')} tip={t('J’aime')} filled={vote === 1} disabled={disabled}
        aria-pressed={vote === 1} onClick={() => onVote(vote === 1 ? 0 : 1)} />
      <IconButton icon="dislike" label={t('Je n’aime pas')} tip={t('Je n’aime pas')} filled={vote === -1} disabled={disabled}
        aria-pressed={vote === -1} onClick={() => onVote(vote === -1 ? 0 : -1)} />
    </div>
  );
}

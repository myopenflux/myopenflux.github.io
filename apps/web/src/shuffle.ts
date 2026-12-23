import type { SelectionCriteria } from '../../../packages/storage/src/media-selection';

// « Tout lire en aléatoire » : une sélection en lecture seule, sans toucher à la file en cours.
export function shuffleHref(criteria: SelectionCriteria, origin: 'explorer' | 'library') {
  const params = new URLSearchParams({ depuis: origin });
  if (criteria.query.trim()) params.set('q', criteria.query.trim());
  if (criteria.kind) params.set('type', criteria.kind);
  if (criteria.shelf) params.set('etagere', criteria.shelf);
  if (criteria.libraryId) params.set('mediatheque', criteria.libraryId);
  if (criteria.progress) params.set('etat', criteria.progress);
  if (criteria.excludeAi) params.set('sans-ia', '1');
  return '#/aleatoire?' + params;
}

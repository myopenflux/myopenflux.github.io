import { Icon } from './Icon';
import { stories } from './tour-stories';
import { t } from './i18n';

/** Les quatre usages à essayer : dernier écran de la présentation et page `#/parcours`. */
export function StoryCards({ onChoose }: { onChoose?(): void }) {
  return <ul className="story-cards">{stories.map(story => <li key={story.id}>
    <a href={'#/parcours?histoire=' + story.id} onClick={onChoose}>
      <span className="story-icon" aria-hidden="true"><Icon name={story.icon} /></span>
      <span><strong>{t(story.name)}</strong><small>{t(story.about)}</small></span>
    </a>
  </li>)}</ul>;
}

import { Icon } from './Icon';
import { stories } from './tour-stories';
import { t } from './i18n';

/** Les quatre usages à essayer : dernier écran de la présentation et page `#/parcours`. */
export function StoryCards({ onChoose }: { onChoose?(): void }) {
  return <ul className="story-cards">{stories.map(story => <li key={story.id}>
    <a href={'#/parcours?histoire=' + story.id} onClick={onChoose}>
      <span className="story-art" aria-hidden="true"><img src={`./examples/covers/${story.cover}.webp`} alt="" width="640" height="640" decoding="async" /><Icon name="play" /></span>
      <span><strong>{t(story.name)}</strong><small>{t(story.about)}</small></span>
    </a>
  </li>)}</ul>;
}

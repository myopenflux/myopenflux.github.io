import { parseMedia, type Media } from '../../../packages/player/src/media';
import type { IconName } from './Icon';
import { exampleEntries, findExamplePlaylist } from './example-libraries';
import { t } from './i18n';

// Parcours de présentation : les quatre histoires de la vidéo, avec les mêmes mots.
// Les textes sont traduits à l'affichage (t), leurs équivalents anglais sont dans i18n/en.ts.
export type StoryId = 'medias' | 'cours' | 'projet' | 'mediatheque';
export type Story = { id: StoryId; icon: IconName; cover: string; name: string; about: string; steps: { say: string; hint: string }[] };

export const stories: readonly Story[] = [
  { id: 'medias', icon: 'headphones', cover: 'reunion-musique', name: 'Mes vidéos, podcasts et audios', about: 'Tout se lit au même endroit. À la suite.', steps: [
    { say: 'Colle un lien dans ta playlist. Un clip.', hint: 'Le lien est prêt : ajoute-le.' },
    { say: 'Un podcast.', hint: 'Même geste, autre site.' },
    { say: 'Un audio perso.', hint: 'Ici, un son d’essai. Chez toi, un MP3 de ton site.' },
    { say: 'Tout se lit au même endroit. À la suite.', hint: 'Lance un média : le suivant s’enchaîne.' },
  ] },
  { id: 'cours', icon: 'pencil', cover: 'anglais-bases', name: 'Mon cours', about: 'Envoie-le avec un lien.', steps: [
    { say: 'Prépare un cours avec tes médias.', hint: 'Change l’ordre : glisse une ligne ou touche une flèche.' },
    { say: 'Envoie-le avec un lien.', hint: 'Touche « Copier le lien ».' },
    { say: 'Ton élève l’ouvre. Sans compte, sans rien installer.', hint: 'Voici sa page. Lance un média.' },
  ] },
  { id: 'projet', icon: 'sparkles', cover: 'ocean', name: 'Mon projet', about: 'Choisis ses couleurs. Ajoute son logo.', steps: [
    { say: 'Crée la page de ton projet.', hint: 'Donne-lui un nom.' },
    { say: 'Choisis ses couleurs.', hint: 'Touche une ambiance : la page change aussitôt.' },
    { say: 'Ajoute son logo.', hint: 'Un logo d’essai est prêt.' },
    { say: 'En ligne, à ton image.', hint: 'Voici la page que ton lien ouvrira.' },
  ] },
  { id: 'mediatheque', icon: 'library', cover: 'reunion-nature', name: 'Ma médiathèque perso', about: 'On t’a partagé une médiathèque ? Copie-la.', steps: [
    { say: 'On t’a partagé une médiathèque ? Copie-la.', hint: 'Un bouton suffit.' },
    { say: 'Garde l’utile.', hint: 'Retire un média, change l’ordre.' },
    { say: 'Renomme-la.', hint: 'Donne-lui ton titre.' },
    { say: 'Ta version est prête. À partager à ton tour.', hint: 'Lance un média ou copie le lien.' },
  ] },
];

export const findStory = (id: string) => stories.find(story => story.id === id);

const site = 'https://myopenflux.github.io/';
const fromExample = (playlist: string, start: string) => {
  const item = findExamplePlaylist(playlist)!.playlist.items.find(({ title }) => title.startsWith(start))!;
  return { url: item.url, title: item.title };
};

/** Liens proposés l'un après l'autre dans « Mes vidéos, podcasts et audios ». */
export const samples = () => [
  fromExample('reunion-musique', 'Nou Lé Kontan'),
  fromExample('reunion-musique', 'Baster'),
  { url: site + 'examples/signal.wav', title: t('Mon audio perso') },
];

export function sampleMedia(index: number): Media {
  const { url, title } = samples()[index];
  return { ...parseMedia(url, title, index === 0 ? 'video' : 'audio'), id: crypto.randomUUID() };
}

// Fichier Drive fictif : montré dans la liste, jamais lu, ni envoyé dans un lien, ni gardé.
const driveExample = 'demo-drive';
export const isPlayable = (media: Media) => media.id !== driveExample;

export function courseEntries(): Media[] {
  const pick = (playlist: string, start: string, kind: 'audio' | 'video') => {
    const { url, title } = fromExample(playlist, start);
    return { ...parseMedia(url, title, kind), id: start };
  };
  return [
    pick('anglais-bases', 'Talking about the office', 'video'),
    { ...parseMedia('https://drive.google.com/file/d/1CoursAnglaisSemaine1/view', t('Mon cours filmé'), 'video'), id: driveExample },
    pick('anglais-bases', 'Progresser en 5 minutes', 'audio'),
    pick('anglais-bases', 'Small Talk Practice', 'video'),
  ];
}

export const receivedEntries = () => exampleEntries(findExamplePlaylist('reunion-nature')!.playlist);

// Association fictive de la vidéo. L'image est servie par l'app : l'essai n'appelle aucun autre site.
export const trialLogo = site + 'examples/logos/bleu-corail.webp';
export const logoImage = (url: string | undefined) => url === trialLogo ? './examples/logos/bleu-corail.webp' : url;

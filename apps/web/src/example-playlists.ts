import { parseMedia, type Media } from '../../../packages/player/src/media';
import type { LibraryColor } from '../../../packages/storage/src/library-identity';

// Playlists d'exemple : uniquement des liens vers des contenus publics, rien n'est hébergé par l'app.
type Item = readonly [url: string, title: string, kind?: 'audio' | 'video'];
export type ExamplePlaylist = { id: string; name: string; description: string; color: LibraryColor; items: readonly Item[] };

const yt = (id: string) => 'https://www.youtube.com/watch?v=' + id;

export const examplePlaylists: readonly ExamplePlaylist[] = [
  { id: 'ia-risques', color: 'coral', name: 'Comprendre les risques de l’IA',
    description: 'Huit vidéos en français et en anglais sur la sécurité et les risques de l’intelligence artificielle.',
    items: [
      [yt('ujkD4SxPKOI'), 'AI Just Crossed the Terrifying Line - Now What? · Kurzgesagt'],
      [yt('7PKx3kS7f4A'), 'Why Asimov’s Laws of Robotics Don’t Work · Computerphile'],
      [yt('2ziuPUeewK0'), 'AI Ruined My Year · Robert Miles AI Safety'],
      [yt('Bj9BD2D3DzA'), 'Tracing the thoughts of a large language model · Anthropic'],
      [yt('GuTgfnkILGs'), 'Le progrès des sciences nous condamne-t-il à l’apocalypse ? · Monsieur Phi'],
      [yt('ZSvt0NoOlDY'), 'Le scénario catastrophe qui arrive avec l’IA · HugoDécrypte'],
      [yt('vTpt8ZX7SMI'), 'Alerte aux dangers de l’intelligence artificielle avec Yoshua Bengio · Radio-Canada Info'],
      [yt('5KVDDfAkRgc'), 'We’re Not Ready for Superintelligence · AI In Context'],
    ] },
  { id: 'bitcoin', color: 'sand', name: 'Bitcoin et blockchain : les documentaires',
    description: 'Cinq documentaires en accès libre, du reportage équilibré à la conférence filmée.',
    items: [
      [yt('8zKuoqZLyKg'), 'The Bitcoin Gospel · VPRO documentary'],
      [yt('PVo5wCSnmSs'), 'Is Bitcoin the way forward, or a high-risk currency? · Journeyman Pictures'],
      [yt('BrRXP1tp6Kw'), 'Bitcoin in Uganda - Empowering People · Bitcoinfilm'],
      [yt('8quGD9W7B2I'), 'Monero Means Money: Cryptocurrency 101 · Monero Community Workgroup'],
      [yt('vaHDsOt2Ovk'), 'Bitcoin Season · Mike Nicoll (film promotionnel)'],
    ] },
  { id: 'reunion-musique', color: 'ocean', name: 'La Réunion : maloya et séga, d’hier à aujourd’hui',
    description: 'Des classiques du maloya et du séga, puis la nouvelle scène locale, dont des morceaux créés avec l’IA.',
    items: [
      [yt('AnoVNgJ-qWg'), 'Rest’la maloya · Alain Peters'],
      [yt('oVlSpfZSgmk'), 'Namouniman · Granmoun Lélé'],
      [yt('74lvAyg_BXQ'), 'Live at Muziekpublique · Danyèl Waro'],
      [yt('XR39JdetMj8'), 'Bato Fou · Ziskakan'],
      [yt('b2Eylm6_9_w'), 'Tiny Desk Concert · Christine Salem'],
      [yt('DvBvT6kHTX0'), 'Rèss la minm · Meddy Gerville'],
      [yt('rBN6yDF4wZ4'), 'Nou Lé Kontan · Lindigo'],
      [yt('pXHsR0DauUA'), 'MISS-IA / Ma Pala (musique créée par IA) · El Bandido 974'],
      [yt('2NFVYy96a3A'), 'Fiy Graamoun Baba · WAZOMI'],
      [yt('eIae9awJS9c'), 'Il était une fois… · Ov3rDoZz_974'],
    ] },
  { id: 'radios-reunion', color: 'mint', name: 'Radios de La Réunion en direct',
    description: 'Sept web radios en flux audio direct. Une radio peut être hors service ou refuser la lecture depuis un autre site.',
    items: [
      ['https://reunion.ice.infomaniak.ch/reunion-128.mp3', 'Réunion La 1ère', 'audio'],
      ['https://freedomice.streamakaci.com/freedom.mp3', 'Radio Freedom', 'audio'],
      ['https://rtlre.ice.infomaniak.ch/rtlre-64.aac', 'Antenne Réunion Radio', 'audio'],
      ['https://exofmreunion.ice.infomaniak.ch/exofmreunion-128.aac', 'Exo FM', 'audio'],
      ['https://kreolfm.ice.infomaniak.ch/kreolfm-96.aac', 'Kréol FM', 'audio'],
      ['https://rereunion.ice.infomaniak.ch/rereunion-64.aac', 'RER', 'audio'],
      ['https://azotradio1.ice.infomaniak.ch/azotradio1-128.mp3', 'Azot Radio', 'audio'],
    ] },
];

export function examplePlaylist(id: string) {
  return examplePlaylists.find(playlist => playlist.id === id);
}

export function exampleEntries(playlist: ExamplePlaylist): Media[] {
  return playlist.items.map(([url, title, kind = 'video'], index) =>
    ({ id: `example-${playlist.id}-${index}`, ...parseMedia(url, title, kind) }));
}

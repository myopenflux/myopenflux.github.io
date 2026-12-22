export const socialSourceNames = { instagram: 'Instagram', facebook: 'Facebook', x: 'X', peertube: 'PeerTube', dailymotion: 'Dailymotion' } as const;
// Instances PeerTube reconnues : le chemin /w/… seul ne suffit pas à distinguer un autre site.
export const peertubeHosts = ['framatube.org', 'tilvids.com', 'video.blender.org', 'diode.zone'];
// Lecteur officiel de l'instance, sans son paquet de commande (AGPL). p2p=0 : l'adresse IP n'est pas partagée entre spectateurs.
export function peertubeEmbedUrl(url: string) {
  const { origin, pathname } = new URL(url);
  return `${origin}/videos/embed/${pathname.split('/').at(-1)}?autoplay=1&p2p=0`;
}
type SocialProvider = keyof typeof socialSourceNames;

export type SocialLink = { source: 'social'; provider: SocialProvider; url: string; title: string };

function publication(provider: SocialProvider, url: string, title: string): SocialLink {
  return { source: 'social', provider, url, title: title.trim() || `Publication ${socialSourceNames[provider]}` };
}

export function parseSocialLink(url: URL, title: string): SocialLink | undefined {
  if (url.port) return;
  const { hostname, pathname, searchParams } = url;
  const path = pathname.replace(/\/$/, '');

  if (['instagram.com', 'www.instagram.com', 'm.instagram.com'].includes(hostname)) {
    const match = /^\/(?:[A-Za-z0-9._]+\/)?(p|reels?|tv)\/([A-Za-z0-9_-]+)$/.exec(path);
    if (match) {
      const [, rawType, id] = match;
      return publication('instagram', `https://www.instagram.com/${rawType === 'reels' ? 'reel' : rawType}/${id}/`, title);
    }
  }

  if (['x.com', 'www.x.com', 'mobile.x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com'].includes(hostname)) {
    const match = /^\/(i\/web|[A-Za-z0-9_]+)\/status\/(\d{1,24})(?:\/video\/\d+)?$/.exec(path);
    if (match) return publication('x', `https://x.com/${match[1]}/status/${match[2]}`, title);
  }

  if (peertubeHosts.includes(hostname)) {
    const match = /^\/(?:w|videos\/watch|videos\/embed)\/([A-Za-z0-9-]{8,40})$/.exec(path);
    if (match) return publication('peertube', `https://${hostname}/w/${match[1]}`, title);
  }

  if (['dailymotion.com', 'www.dailymotion.com', 'dai.ly'].includes(hostname)) {
    const id = hostname === 'dai.ly' ? /^\/([a-z0-9]{4,12})$/i.exec(path)?.[1]
      : /^\/video\/([a-z0-9]{4,12})$/i.exec(path)?.[1] ?? /^\/embed\/video\/([a-z0-9]{4,12})$/i.exec(path)?.[1];
    if (id) return publication('dailymotion', `https://www.dailymotion.com/video/${id}`, title);
  }

  if (hostname === 'fb.watch' && /^\/[A-Za-z0-9_-]+$/.test(path)) {
    return publication('facebook', `https://fb.watch${path}/`, title);
  }

  if (['facebook.com', 'www.facebook.com', 'm.facebook.com', 'web.facebook.com'].includes(hostname)) {
    const video = searchParams.get('v');
    if ((path === '/watch' || path === '/video.php') && video && /^\d{1,24}$/.test(video)) {
      return publication('facebook', `https://www.facebook.com/watch/?v=${video}`, title);
    }
    if (/^\/(?:reels?\/\d+|share\/[vrp]\/[A-Za-z0-9_-]+|[A-Za-z0-9._-]+\/(?:videos\/\d+|posts\/[A-Za-z0-9_-]+))$/.test(path)) {
      return publication('facebook', `https://www.facebook.com${path}/`, title);
    }
  }
}

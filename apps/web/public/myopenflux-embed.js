(() => {
  const playerPath = new URL('./embed/', document.currentScript.src);

  class MyOpenFluxEmbed extends HTMLElement {
    static observedAttributes = ['src', 'height'];

    constructor() {
      super();
      this.attachShadow({ mode: 'open' });
    }

    connectedCallback() {
      this.render();
    }

    attributeChangedCallback() {
      if (this.isConnected) this.render();
    }

    render() {
      let source;
      try {
        source = new URL(this.getAttribute('src') ?? '', playerPath);
      } catch {
        return;
      }
      if (source.origin !== playerPath.origin || source.pathname !== playerPath.pathname || !source.hash.startsWith('#/open?')) {
        this.shadowRoot.textContent = 'Lien du lecteur MyOpenFlux invalide.';
        return;
      }

      let frame = this.shadowRoot.querySelector('iframe');
      if (!frame) {
        frame = document.createElement('iframe');
        frame.title = 'Playlist MyOpenFlux';
        frame.loading = 'lazy';
        frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
        frame.allowFullscreen = true;
        frame.style.cssText = 'display:block;width:100%;border:0';
        this.shadowRoot.replaceChildren(frame);
      }
      const requestedHeight = Number(this.getAttribute('height') || 570);
      frame.height = String(Number.isFinite(requestedHeight) ? Math.min(2160, Math.max(240, Math.round(requestedHeight))) : 570);
      if (frame.src !== source.href) frame.src = source.href;
    }
  }

  if (!customElements.get('myopenflux-embed')) customElements.define('myopenflux-embed', MyOpenFluxEmbed);
})();

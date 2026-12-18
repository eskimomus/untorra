(() => {
  const videoSources = new Map();

  class UntorraSceneMedia {
    static preload(source) {
      if (!videoSources.has(source)) {
        const loading = loadingProgress.download(source, 'blob')
          .then(blob => URL.createObjectURL(blob))
          .catch(() => {
            videoSources.delete(source);
            return source;
          });
        videoSources.set(source, loading);
      }
      return videoSources.get(source);
    }

    constructor(image, isPaused) {
      this.image = image;
      this.isPaused = isPaused;
      this.frame = document.createElement('div');
      this.frame.className = 'scene-frame';
      image.replaceWith(this.frame);
      this.frame.appendChild(image);
      this.video = document.createElement('video');
      this.video.className = 'scene-video';
      this.video.hidden = true;
      this.video.muted = true;
      this.video.defaultMuted = true;
      this.video.loop = true;
      this.video.playsInline = true;
      this.video.preload = 'auto';
      this.video.disablePictureInPicture = true;
      this.video.setAttribute('aria-hidden', 'true');
      this.frame.appendChild(this.video);
      this.video.addEventListener('error', () => {
        if (this.video.error) { this.ready = false; this.video.hidden = true; this.sync(); }
      });
    }

    prepare(node) {
      clearTimeout(this.releaseTimer);
      this.releaseTimer = null;
      const source = typeof node.video === 'function' ? node.video() : node.video;
      this.video.hidden = true;
      if (source && source === this.source) return;
      this.release();
      this.redImage = typeof node.blinkImage === 'function' ? node.blinkImage() : node.blinkImage;
      if (!source) return;
      this.source = source;
      this.columns = node.videoColumns || 1;
      this.video.style.width = this.columns * 100 + '%';
      this.showVariant(this.image.getAttribute('src'));
      let timer;
      const finish = ready => {
        if (this.cancelLoad !== failed) return;
        clearTimeout(timer);
        this.video.removeEventListener('loadeddata', loaded);
        this.video.removeEventListener('error', failed);
        this.cancelLoad = null;
        this.ready = ready;
        if (!ready) this.video.hidden = true;
        this.sync();
      };
      const loaded = () => finish(true);
      const failed = () => finish(false);
      this.cancelLoad = failed;
      this.video.addEventListener('loadeddata', loaded);
      this.video.addEventListener('error', failed);
      timer = setTimeout(failed, 5000);
      const resource = videoSources.get(source) || Promise.resolve(source);
      resource.then(url => {
        if (this.source !== source || this.cancelLoad !== failed) return;
        this.video.src = url;
        this.video.load();
        if (this.video.readyState >= 2) loaded();
      });
    }

    async start() {
      const token = Symbol();
      this.starting = token;
      let timer;
      try {
        const played = await Promise.race([
          this.video.play().then(() => true),
          new Promise(resolve => { timer = setTimeout(() => resolve(false), 1000); }),
        ]);
        if (this.starting !== token) return;
        if (!played) throw new Error('Playback timed out');
        this.video.hidden = false;
      } catch {
        if (this.starting !== token) return;
        this.playFailed = true;
        this.video.hidden = true;
        this.video.pause();
      } finally {
        clearTimeout(timer);
        if (this.starting === token) this.starting = null;
      }
    }

    showVariant(source) {
      this.video.style.transform = this.columns === 2 && source === this.redImage ? 'translateX(-50%)' : '';
    }

    setActive(active) {
      if (active && !this.active) this.playFailed = false;
      this.active = active;
      this.frame.classList.toggle('active', active);
      clearTimeout(this.releaseTimer);
      this.releaseTimer = active ? null : setTimeout(() => {
        this.releaseTimer = null;
        this.release();
      }, 750);
      this.sync();
    }

    sync() {
      if (!this.active || !this.ready || this.isPaused()) {
        // A late play() completion must not reveal a paused or recycled frame.
        this.starting = null;
        this.video.pause();
        return;
      }
      if (!this.starting && !this.playFailed && (this.video.paused || this.video.hidden)) void this.start();
    }

    release() {
      this.starting = null;
      this.playFailed = false;
      this.cancelLoad?.();
      this.video.pause();
      this.video.hidden = true;
      this.ready = false;
      this.source = null;
      if (this.video.hasAttribute('src')) {
        this.video.removeAttribute('src');
        this.video.load();
      }
    }
  }
  window.UntorraSceneMedia = UntorraSceneMedia;
})();

const loadingProgress = (() => {
  const files = new Map();
  let total = 0;
  let received = 0;
  let pending = false;
  let knownSizes = true;

  function register(source) {
    const path = decodeURIComponent(source.split('?')[0]);
    if (!files.has(path)) {
      const size = window.UntorraAssetSizes?.[path];
      if (!Number.isSafeInteger(size)) {
        knownSizes = false;
        console.warn('Missing preload size:', path);
      }
      files.set(path, { size, loaded: 0 });
      total += size || 0;
    }
    return files.get(path);
  }

  function record(file, bytes) {
    if (!file.size || bytes <= file.loaded) return;
    const loaded = Math.min(file.size, bytes);
    received += loaded - file.loaded;
    file.loaded = loaded;
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      renderLoadingPercent();
    });
  }

  function image(element, source) {
    const file = register(source);
    element.addEventListener('load', () => record(file, file.size), { once: true });
    element.src = source;
  }

  function download(source, type = 'arraybuffer') {
    const file = register(source);
    return new Promise((resolve, reject) => {
      const request = new XMLHttpRequest();
      request.open('GET', source);
      request.responseType = type;
      request.onprogress = event => {
        if (request.status === 200) record(file, event.loaded);
      };
      request.onload = () => {
        if (request.status !== 200) return reject(new Error(source + ': HTTP ' + request.status));
        record(file, request.response.byteLength ?? request.response.size);
        resolve(request.response);
      };
      request.onerror = request.onabort = request.ontimeout = () => reject(new Error('Download failed: ' + source));
      request.timeout = 120000;
      request.send();
    });
  }

  function display(fallbackPercent) {
    if (!knownSizes || !total) return fallbackPercent;
    const label = document.getElementById('loading-bytes');
    const russian = document.documentElement.lang === 'ru';
    const format = bytes => (bytes / 1000000).toFixed(2).replace('.', russian ? ',' : '.');
    label.textContent = format(received) + ' / ' + format(total) + (russian ? ' МБ' : ' MB');
    return Math.min(fallbackPercent === 100 ? 100 : 99, Math.floor(100 * received / total));
  }

  return { register, image, download, display };
})();

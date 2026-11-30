const stopTracks = stream => stream?.getTracks().forEach(track => track.stop());

export function createPhoneCamera(video, onChange, { secure = globalThis.isSecureContext, devices = globalThis.navigator?.mediaDevices } = {}) {
  let stream = null;
  let version = 0;
  let state = { active: false, pending: false, message: '' };
  function update(active, pending, message = '') {
    state = { active, pending, message };
    onChange(state);
  }

  function stop(message = '') {
    version++;
    const previous = stream;
    stream = null;
    stopTracks(previous);
    if (video.srcObject) video.pause();
    video.srcObject = null;
    video.hidden = true;
    update(false, false, message);
  }

  async function start() {
    if (state.active || state.pending) return;
    if (!secure || !devices?.getUserMedia) {
      update(false, false, secure
        ? 'Камера недоступна в этом браузере. Откройте игру в Safari или Chrome.'
        : 'Для камеры нужна HTTPS-ссылка. Полигон доступен без камеры.');
      return;
    }
    const request = ++version;
    update(false, true, 'Ожидаем разрешение на камеру…');
    try {
      const media = await devices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      if (request !== version) { stopTracks(media); return; }
      stream = media;
      const [track] = media.getVideoTracks();
      if (!track) { stop('Браузер не предоставил видео. Включён полигон.'); return; }
      track.addEventListener('ended', () => {
        if (stream === media) stop('Камера отключилась. Включён полигон.');
      }, { once: true });
      video.muted = true;
      video.srcObject = media;
      video.hidden = false;
      await video.play();
      if (request === version) update(true, false);
    } catch (error) {
      if (request !== version) return;
      const message = error?.name === 'NotAllowedError'
        ? 'Браузер не дал доступ к камере. Включён полигон.'
        : 'Камеру не удалось запустить. Включён полигон.';
      stop(message);
    }
  }
  return { start, stop, get state() { return state; } };
}

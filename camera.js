let stream = null;
export function stopCamera(video) {
  if (stream) { stream.getTracks().forEach(track => track.stop()); stream = null; }
  if (video) video.srcObject = null;
}
export async function startCamera(video, facing = 'user') {
  if (!window.isSecureContext) throw new Error('Камера доступна только по HTTPS (GitHub Pages) или на localhost.');
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Браузер не поддерживает доступ к камере. Откройте сайт в Safari или Chrome, не во встроенном браузере мессенджера.');
  stopCamera(video); video.muted = true; video.autoplay = true; video.playsInline = true;
  const options = [
    { audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } } },
    { audio: false, video: { facingMode: { ideal: facing } } },
    { audio: false, video: true }
  ];
  let lastError;
  for (const constraints of options) {
    try {
      stream = await navigator.mediaDevices.getUserMedia(constraints);
      video.srcObject = stream; await video.play(); return stream;
    } catch (error) {
      lastError = error;
      stream?.getTracks().forEach(track => track.stop()); stream = null; video.srcObject = null;
      if (['NotAllowedError', 'NotReadableError', 'SecurityError'].includes(error.name)) break;
    }
  }
  const messages = {
    NotAllowedError: 'Доступ к камере запрещён. На iPhone откройте настройки сайта в Safari и разрешите камеру. На компьютере проверьте значок камеры/замка возле адреса.',
    NotFoundError: 'Камера не найдена. Проверьте, что устройство имеет доступную камеру.',
    NotReadableError: 'Камера занята другой программой или системой. Закройте другие приложения, использующие камеру.',
    SecurityError: 'Браузер заблокировал доступ к камере. Откройте сайт напрямую в Safari или Chrome по HTTPS.',
    OverconstrainedError: 'Камера не поддерживает запрошенный режим. Попробуйте другую камеру.'
  };
  throw new Error(messages[lastError?.name] || ('Не удалось запустить камеру: ' + (lastError?.name || 'ошибка') + ' — ' + (lastError?.message || 'неизвестная причина')));
}

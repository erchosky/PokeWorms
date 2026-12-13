/** Record a fresh animation, even if the visible podium is paused or has finished.
 * Return a cancellation handle so navigating away cannot trigger a late download. */
export function recordPodium(
  preview: HTMLCanvasElement,
  animate: (canvas: HTMLCanvasElement) => () => void,
  done: (ok: boolean) => void,
): () => void {
  let stream: MediaStream | undefined;
  let recorder: MediaRecorder | undefined;
  let stopDrawing: (() => void) | undefined;
  let timer: number | undefined;
  let cancelled = false;

  function release() {
    window.clearTimeout(timer);
    stopDrawing?.();
    stopDrawing = undefined;
    if (recorder) {
      recorder.onstop = recorder.onerror = recorder.ondataavailable = null;
      if (recorder.state !== 'inactive') recorder.stop();
    }
    stream?.getTracks().forEach(track => track.stop());
    stream = undefined;
  }

  function download(blob: Blob | null, extension: string) {
    if (cancelled) return;
    if (!blob?.size) return done(false);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `pokeworms-victoria-${Date.now()}.${extension}`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    done(true);
  }

  function snapshot() {
    release();
    try {
      preview.toBlob(blob => download(blob, 'png'));
    } catch {
      done(false);
    }
  }

  try {
    const canvas = document.createElement('canvas');
    const mime = typeof MediaRecorder !== 'undefined' && typeof canvas.captureStream === 'function' &&
      ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(type => MediaRecorder.isTypeSupported(type));
    if (mime) {
      stopDrawing = animate(canvas);
      stream = canvas.captureStream(30);
      recorder = new MediaRecorder(stream, { mimeType: mime });
      const chunks: Blob[] = [];
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = snapshot;
      recorder.onstop = () => {
        if (!chunks.length) return snapshot();
        release();
        download(new Blob(chunks, { type: mime }), 'webm');
      };
      recorder.start();
      timer = window.setTimeout(() => {
        if (recorder?.state === 'recording') recorder.stop();
      }, 2500);
    } else snapshot();
  } catch {
    snapshot();
  }
  return () => {
    cancelled = true;
    release();
  };
}

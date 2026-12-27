/**
 * Fabriquer une story vidéo MP4 (H.264) image par image, sur le téléphone.
 *
 * WebCodecs encode chaque image du canvas plus vite que le temps réel (3 s de
 * vidéo en 1 s sur un iPhone, mesuré le 29/11/2026 avec la page de labo), et
 * mp4-muxer (MIT) range les images dans un fichier MP4. Instagram accepte ce
 * fichier en story depuis la feuille de partage (vérifié sur iPhone).
 *
 * Sans WebCodecs ou sans codec H.264, `canEncodeStoryVideo` répond non et
 * l'appelant garde l'image fixe.
 */

const CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.42003e'];

export const canEncodeStoryVideo = (): boolean =>
  typeof window !== 'undefined' && typeof window.VideoEncoder === 'function' && typeof window.VideoFrame === 'function';

/**
 * `draw(t)` dessine l'instant `t` (en secondes) dans `canvas`, tout de suite ou
 * après une attente (une image d'extrait à décoder). Renvoie le MP4,
 * ou null si le téléphone ne sait pas encoder.
 */
export async function encodeStoryVideo(
  canvas: HTMLCanvasElement,
  draw: (t: number) => void | Promise<void>,
  opts: { seconds: number; fps?: number; bitrate?: number; onProgress?: (share: number) => void }
): Promise<Blob | null> {
  if (!canEncodeStoryVideo()) return null;
  const fps = opts.fps ?? 30;
  const frames = Math.round(opts.seconds * fps);
  const { width, height } = canvas;
  // Un canvas jamais dimensionné fait 300 × 150 : ce serait la taille de la vidéo.
  if (width < 200 || height < 200) throw new Error('canvas non dimensionné');

  let config: VideoEncoderConfig | null = null;
  for (const codec of CODECS) {
    const candidate: VideoEncoderConfig = { codec, width, height, bitrate: opts.bitrate ?? 8_000_000, framerate: fps };
    const support = await VideoEncoder.isConfigSupported(candidate).catch(() => null);
    if (support?.supported) {
      config = candidate;
      break;
    }
  }
  if (!config) return null;

  const { Muxer, ArrayBufferTarget } = await import('mp4-muxer');
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width, height },
    fastStart: 'in-memory',
  });
  let failure: unknown = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => {
      failure = e;
    },
  });
  encoder.configure(config);

  for (let i = 0; i < frames; i++) {
    if (failure) break;
    try {
      const pending = draw(i / fps);
      if (pending) await pending;
    } catch (e) {
      if (encoder.state !== 'closed') encoder.close();
      throw e;
    }
    const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
    encoder.encode(frame, { keyFrame: i % fps === 0 });
    frame.close();
    // Laisse respirer la page (et l'encodeur) : la feuille reste animée pendant la fabrication.
    if (i % 10 === 0) {
      opts.onProgress?.(i / frames);
      await new Promise((r) => setTimeout(r, 0));
    }
    // Une image en attente pèse 8 Mo : on laisse l'encodeur rattraper son retard.
    while (encoder.encodeQueueSize > 4 && !failure) await new Promise((r) => setTimeout(r, 4));
  }
  await encoder.flush();
  encoder.close();
  if (failure) throw failure;
  muxer.finalize();
  opts.onProgress?.(1);
  return new Blob([muxer.target.buffer], { type: 'video/mp4' });
}

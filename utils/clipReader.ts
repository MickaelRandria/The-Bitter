/**
 * Lire un petit MP4 (H.264, sans image B) image par image, avec WebCodecs.
 *
 * Avancer un <video> par `currentTime` ne garantit pas l'image demandée, et
 * coûte cher sur téléphone. Ici chaque image sort du décodeur dans l'ordre, une
 * seule fois. Le lecteur de MP4 ne couvre que nos propres extraits, préparés
 * par scripts/clips-story.cjs.
 */

export interface ClipTrack {
  codec: string;
  /** Le bloc `avcC`, que le décodeur attend à part. */
  description: Uint8Array;
  samples: { offset: number; size: number; key: boolean }[];
}

/** Où sont les images dans le fichier. Lève une erreur si le MP4 n'est pas lisible ici. */
export function readClipTrack(buffer: ArrayBuffer): ClipTrack {
  const view = new DataView(buffer);
  const type = (at: number) => String.fromCharCode(...new Uint8Array(buffer, at, 4));
  const find = (name: string, from: number, to: number) => {
    for (let at = from; at + 8 <= to; ) {
      const size = view.getUint32(at);
      if (size < 8) break;
      if (type(at + 4) === name) return { from: at + 8, to: at + size };
      at += size;
    }
    throw new Error(`MP4 : ${name} introuvable`);
  };
  let box = { from: 0, to: buffer.byteLength };
  for (const name of ['moov', 'trak', 'mdia', 'minf', 'stbl']) box = find(name, box.from, box.to);
  const table = (name: string) => find(name, box.from, box.to).from + 4;

  const avc1 = find('avc1', table('stsd') + 4, box.to);
  const avcC = find('avcC', avc1.from + 78, avc1.to);
  const description = new Uint8Array(buffer.slice(avcC.from, avcC.to));
  const codec = `avc1.${[1, 2, 3].map((i) => description[i].toString(16).padStart(2, '0')).join('')}`;

  const stsz = table('stsz');
  const fixed = view.getUint32(stsz);
  const count = view.getUint32(stsz + 4);
  const stss = table('stss');
  const keys = new Set(Array.from({ length: view.getUint32(stss) }, (_, i) => view.getUint32(stss + 4 + i * 4)));
  const stco = table('stco');
  const stsc = table('stsc');
  const runs = Array.from({ length: view.getUint32(stsc) }, (_, i) => ({
    first: view.getUint32(stsc + 4 + i * 12),
    perChunk: view.getUint32(stsc + 8 + i * 12),
  }));

  const samples: ClipTrack['samples'] = [];
  for (let chunk = 1; chunk <= view.getUint32(stco) && samples.length < count; chunk++) {
    let offset = view.getUint32(stco + chunk * 4);
    const run = runs.filter((r) => r.first <= chunk).pop()!;
    for (let i = 0; i < run.perChunk && samples.length < count; i++) {
      const size = fixed || view.getUint32(stsz + 8 + samples.length * 4);
      samples.push({ offset, size, key: keys.has(samples.length + 1) });
      offset += size;
    }
  }
  return { codec, description, samples };
}

export interface ClipReader {
  /** L'image `index`. On ne peut qu'avancer. Elle reste valable jusqu'à l'appel suivant. */
  at: (index: number) => Promise<VideoFrame>;
  close: () => void;
}

/** Sans aucune image pendant ce temps, on renonce : la photo de l'épisode prend le relais. */
const STALL_MS = 6000;

/** Ouvre un extrait, ou null si le téléphone ne sait pas le décoder. */
export async function openClip(url: string, fps: number): Promise<ClipReader | null> {
  if (typeof window === 'undefined' || typeof window.VideoDecoder !== 'function') return null;
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const buffer = await response.arrayBuffer();
    const { codec, description, samples } = readClipTrack(buffer);
    const config: VideoDecoderConfig = { codec, description };
    if (!(await VideoDecoder.isConfigSupported(config)).supported) return null;

    const queue: VideoFrame[] = [];
    let failure: unknown = null;
    let wake = () => {};
    const decoder = new VideoDecoder({
      output: (frame) => {
        queue.push(frame);
        wake();
      },
      error: (e) => {
        failure = e;
        wake();
      },
    });
    decoder.configure(config);

    let sent = 0;
    let current: VideoFrame | null = null;
    let position = -1;
    const send = () => {
      const s = samples[sent];
      decoder.decode(
        new EncodedVideoChunk({
          type: s.key ? 'key' : 'delta',
          timestamp: Math.round((sent * 1e6) / fps),
          data: new Uint8Array(buffer, s.offset, s.size),
        })
      );
      sent += 1;
      // La dernière image ne sort de certains décodeurs qu'après un `flush`.
      if (sent === samples.length) decoder.flush().catch((e) => ((failure ??= e), wake()));
    };

    const pull = async () => {
      const start = performance.now();
      while (queue.length === 0) {
        if (failure) throw failure;
        if (performance.now() - start > STALL_MS) throw new Error('décodage bloqué');
        // Quelques images d'avance ; davantage si le décodeur en garde sous le coude.
        const waited = performance.now() - start > 120;
        if (sent < samples.length && (decoder.decodeQueueSize < 4 || waited)) send();
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 20);
          wake = () => {
            clearTimeout(timer);
            resolve();
          };
          if (queue.length || failure) wake();
        });
      }
      return queue.shift()!;
    };

    return {
      at: async (index) => {
        const wanted = Math.min(index, samples.length - 1);
        while (position < wanted) {
          const next = await pull();
          current?.close();
          current = next;
          position += 1;
        }
        return current!;
      },
      close: () => {
        current?.close();
        queue.splice(0).forEach((f) => f.close());
        if (decoder.state !== 'closed') decoder.close();
      },
    };
  } catch {
    return null;
  }
}

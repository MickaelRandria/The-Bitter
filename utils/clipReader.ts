/**
 * Lire un extrait de story animée : une suite d'images WebP dans un seul fichier.
 *
 * La première version livrait un MP4 décodé par WebCodecs. Ça marchait sur
 * ordinateur, pas sur le téléphone du propriétaire (27/12/2026) : les photos
 * remplaçaient les extraits. Une image, elle, s'ouvre partout.
 *
 * Le fichier (scripts/clips-story.cjs) : le nombre d'images, la taille de
 * chacune (entiers 32 bits, petit-boutistes), puis les images bout à bout.
 */
export function readClipIndex(buffer: ArrayBuffer): { offset: number; size: number }[] {
  const view = new DataView(buffer);
  const count = view.getUint32(0, true);
  let offset = 4 + count * 4;
  const frames = Array.from({ length: count }, (_, i) => {
    const size = view.getUint32(4 + i * 4, true);
    const frame = { offset, size };
    offset += size;
    return frame;
  });
  if (count === 0 || offset !== buffer.byteLength) throw new Error('extrait incomplet');
  return frames;
}

export interface ClipReader {
  /** L'image `index`, valable jusqu'à l'appel suivant. */
  at: (index: number) => Promise<ImageBitmap>;
  close: () => void;
}

async function download(url: string, retries = 1): Promise<ArrayBuffer> {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`extrait ${response.status}`);
    return await response.arrayBuffer();
  } catch (e) {
    if (retries <= 0) throw e;
    return download(url, retries - 1);
  }
}

/** Ouvre un extrait. Lève une erreur s'il ne se charge pas : on ne montre pas autre chose à sa place. */
export async function openClip(url: string): Promise<ClipReader> {
  const buffer = await download(url);
  const frames = readClipIndex(buffer);
  const decode = (i: number) =>
    createImageBitmap(new Blob([new Uint8Array(buffer, frames[i].offset, frames[i].size)], { type: 'image/webp' }));
  let current: ImageBitmap | null = null;
  /** L'image suivante se prépare pendant que l'encodeur travaille sur celle-ci. */
  let ahead: { index: number; image: Promise<ImageBitmap> } | null = null;
  const drop = () => {
    ahead?.image.then((image) => image.close()).catch(() => undefined);
    ahead = null;
  };
  return {
    at: async (index) => {
      const i = Math.min(index, frames.length - 1);
      let next: Promise<ImageBitmap>;
      if (ahead?.index === i) {
        next = ahead.image;
        ahead = null;
      } else {
        drop();
        next = decode(i);
      }
      if (i + 1 < frames.length) {
        ahead = { index: i + 1, image: decode(i + 1) };
        ahead.image.catch(() => undefined);
      }
      const image = await next;
      current?.close();
      current = image;
      return image;
    },
    close: () => {
      drop();
      current?.close();
      current = null;
    },
  };
}

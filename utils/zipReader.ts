/**
 * Lecteur ZIP minimal, entièrement dans le navigateur : sert à ouvrir l'export
 * Letterboxd sans le faire extraire à la main.
 *
 * Il lit le répertoire central de l'archive, puis décompresse les seules entrées
 * demandées avec `DecompressionStream('deflate-raw')` (Safari 16.4+, Chrome 103+,
 * Firefox 113+), sans dépendance. Il gère les entrées stockées (méthode 0) et
 * compressées (méthode 8), ce que produisent tous les outils courants. Le ZIP64
 * (archives de plus de 4 Go) n'est pas géré : un export Letterboxd pèse quelques Mo.
 */

export class ZipFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ZipFormatError';
  }
}

export interface ZipEntry {
  /** Chemin dans l'archive, avec des `/`. */
  path: string;
  method: number;
  compressedSize: number;
  localHeaderOffset: number;
}

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

/** Liste les fichiers d'une archive (les dossiers sont omis). */
export function listZipEntries(buffer: ArrayBuffer): ZipEntry[] {
  const view = new DataView(buffer);
  // La fin du répertoire central est dans les 22 + 65 535 derniers octets.
  let eocd = -1;
  for (let i = buffer.byteLength - 22; i >= Math.max(0, buffer.byteLength - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === EOCD_SIGNATURE) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ZipFormatError('Ce fichier n’est pas une archive ZIP.');

  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder();
  const entries: ZipEntry[] = [];

  for (let n = 0; n < count; n++) {
    if (offset + 46 > buffer.byteLength || view.getUint32(offset, true) !== CENTRAL_SIGNATURE) {
      throw new ZipFormatError('Archive ZIP abîmée.');
    }
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);
    const path = decoder.decode(new Uint8Array(buffer, offset + 46, nameLength)).replace(/\\/g, '/');
    if (!path.endsWith('/')) entries.push({ path, method, compressedSize, localHeaderOffset });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Contenu texte (UTF-8) d'une entrée de l'archive. */
export async function readZipText(buffer: ArrayBuffer, entry: ZipEntry): Promise<string> {
  const view = new DataView(buffer);
  const at = entry.localHeaderOffset;
  if (view.getUint32(at, true) !== LOCAL_SIGNATURE) throw new ZipFormatError('Archive ZIP abîmée.');
  const start = at + 30 + view.getUint16(at + 26, true) + view.getUint16(at + 28, true);
  const raw = new Uint8Array(buffer, start, entry.compressedSize);
  let bytes: Uint8Array;
  if (entry.method === 0) bytes = raw;
  else if (entry.method === 8) bytes = await inflateRaw(raw);
  else throw new ZipFormatError(`Compression non prise en charge (méthode ${entry.method}).`);
  // BOM UTF-8 éventuel retiré, sinon la première colonne s'appellerait « \uFEFFDate ».
  return new TextDecoder().decode(bytes).replace(/^\uFEFF/, '');
}

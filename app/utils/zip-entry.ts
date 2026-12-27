const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_ENTRY = 0x04034b50;
const MAX_ENTRY_BYTES = 5 * 1024 * 1024;
const MAX_DIRECTORY_BYTES = 16 * 1024 * 1024;

async function view(file: Blob, start: number, end: number) {
  return new DataView(await file.slice(start, end).arrayBuffer());
}

async function readLimited(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_ENTRY_BYTES) {
      await reader.cancel();
      throw new Error('ZIP entry is too large');
    }
    text += decoder.decode(value, { stream: true });
  }
}

/**
 * Reads one text entry without loading the archive, which may hold hundreds of megabytes of G-code and meshes.
 * Returns null when the entry does not exist and throws when the file is not a readable ZIP archive.
 */
export async function readZipTextEntry(file: Blob, path: string): Promise<string | null> {
  // The end record is 22 bytes, optionally followed by a comment of up to 65,535 bytes.
  const tail = await view(file, Math.max(0, file.size - 65557), file.size);
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== END_OF_DIRECTORY) end--;
  if (end < 0) throw new Error('Not a ZIP archive');

  const directorySize = tail.getUint32(end + 12, true);
  const directoryStart = tail.getUint32(end + 16, true);
  if (directorySize > MAX_DIRECTORY_BYTES) throw new Error('ZIP directory is too large');
  const directory = await view(file, directoryStart, directoryStart + directorySize);

  let offset = 0;
  while (offset + 46 <= directory.byteLength && directory.getUint32(offset, true) === DIRECTORY_ENTRY) {
    const method = directory.getUint16(offset + 10, true);
    const compressedSize = directory.getUint32(offset + 20, true);
    const nameLength = directory.getUint16(offset + 28, true);
    const name = new TextDecoder().decode(new Uint8Array(directory.buffer, offset + 46, nameLength));
    if (name.toLowerCase() === path.toLowerCase()) {
      if (compressedSize > MAX_ENTRY_BYTES) throw new Error('ZIP entry is too large');
      const localStart = directory.getUint32(offset + 42, true);
      const local = await view(file, localStart, localStart + 30);
      if (local.getUint32(0, true) !== LOCAL_ENTRY) throw new Error('Invalid ZIP entry');
      const start = localStart + 30 + local.getUint16(26, true) + local.getUint16(28, true);
      const data = file.slice(start, start + compressedSize).stream();
      if (method === 0) return readLimited(data);
      if (method === 8) return readLimited(data.pipeThrough(new DecompressionStream('deflate-raw')));
      throw new Error('Unsupported ZIP compression');
    }
    offset +=
      46 + nameLength + directory.getUint16(offset + 30, true) + directory.getUint16(offset + 32, true);
  }
  return null;
}

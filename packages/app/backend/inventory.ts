import { Reader, ZipReader } from "@zip.js/zip.js/lib/zip-core-native.js";
import { createHash } from "tjs:hashing";
import { format } from "date-fns";
import type { System } from "../src/library";
export type Item = {
  name: string;
  member: string;
  occurrence: number;
  stamp: string;
  size: number;
  hashes?: string[];
  read?: () => Promise<string[]>;
  parts: Item[];
  positions?: number[];
  incomplete: boolean;
};
export const fileKey = (f: Pick<Item, "name" | "member" | "occurrence">) =>
  JSON.stringify([f.name, f.member, f.occurrence]);
const ext = (s: string) => s.split(".").pop()!.toLowerCase();
function digester(name: string, size: number) {
  const hash = createHash("sha256");
  const header = ext(name) === "nes" ? 16 : ext(name) === "smc" && size % 1024 === 512 ? 512 : 0;
  let offset = 0,
    alt = header ? createHash("sha256") : null;
  return {
    write(chunk: Uint8Array) {
      if (
        offset === 0 &&
        header === 16 &&
        !(chunk[0] === 78 && chunk[1] === 69 && chunk[2] === 83 && chunk[3] === 26)
      )
        alt = null;
      hash.update(chunk);
      if (alt && offset + chunk.length > header)
        alt.update(chunk.subarray(Math.max(0, header - offset)));
      offset += chunk.length;
      if (offset > size) throw Error("Entry exceeds declared size");
    },
    finish() {
      if (offset !== size) throw Error("File changed while reading");
      return alt ? [hash.digest(), alt.digest()] : [hash.digest()];
    },
  };
}
async function digestFile(path: string, size: number) {
  const handle = await tjs.open(path, "r");
  try {
    const buf = new Uint8Array(65536),
      digest = digester(path, size);
    for (;;) {
      const n = await handle.read(buf);
      if (!n) break;
      digest.write(buf.subarray(0, n));
    }
    return digest.finish();
  } finally {
    await handle.close();
  }
}
class DiskReader extends Reader<string> {
  constructor(
    private filename: string,
    size: number,
  ) {
    super(filename);
    this.size = size;
  }
  async readUint8Array(index: number, length: number) {
    if (index < 0 || length > 64 * 1024 * 1024 || index + length > this.size)
      throw Error("Invalid ZIP range");
    const handle = await tjs.open(this.filename, "r");
    try {
      const bytes = new Uint8Array(length);
      for (let pos = 0; pos < length;) {
        const n = await handle.read(bytes.subarray(pos), index + pos);
        if (!n) throw Error("Truncated ZIP");
        pos += n;
      }
      return bytes;
    } finally {
      await handle.close();
    }
  }
}
async function archive(path: string, root: Item, accept: (s: string) => boolean, arcade: boolean) {
  const zip = new ZipReader(new DiskReader(path, root.size), { useWebWorkers: false });
  const seen = new Map<string, number>();
  const members: Item[] = [];
  try {
    for await (const entry of zip.getEntriesGenerator()) {
      if (entry.directory || (!arcade && !accept(entry.filename))) continue;
      const member = entry.filename,
        occurrence = seen.get(member) ?? 0;
      seen.set(member, occurrence + 1);
      const size = entry.uncompressedSize;
      if (entry.encrypted) throw Error("Encrypted ZIP member");
      members.push({
        ...root,
        member,
        occurrence,
        size,
        stamp: root.stamp + ":" + entry.signature,
        parts: [],
        read: async () => {
          if (size > 512 * 1024 * 1024) throw Error("ZIP member exceeds checksum limit");
          const digest = digester(member, size);
          await entry.getData(new WritableStream<Uint8Array>({ write: digest.write }), {
            checkSignature: true,
          });
          return digest.finish();
        },
      });
    }
    return members;
  } finally {
    await zip.close();
  }
}
export async function inventory(path: string, system: System) {
  const extensions = new Set(system.extensions.split(" "));
  const accept = (s: string) => s.includes(".") && extensions.has(ext(s));
  const available = new Map<string, Item>(),
    files: Item[] = [],
    roots: Item[] = [],
    linked = new Set<Item>();
  const errors: string[] = [],
    failed = new Set<string>();
  for await (const e of await tjs.readDir(path)) {
    if (!e.isFile || e.isSymbolicLink) continue;
    const name = e.name,
      full = path + "/" + name;
    const { size, mtim } = await tjs.stat(full);
    const stamp = format(mtim, "T") + ":" + size;
    available.set(name, {
      name,
      member: "",
      occurrence: 0,
      size,
      stamp,
      read: () => digestFile(full, size),
      parts: [],
      incomplete: false,
    });
  }
  for (const f of available.values()) {
    const full = path + "/" + f.name,
      kind = ext(f.name);
    try {
      if (kind === "zip") {
        const members = await archive(
          full,
          f,
          extensions.has("zip") ? () => true : accept,
          !!system.arcade,
        );
        if (system.arcade) {
          f.parts = members;
          f.read = undefined;
          files.push(f);
          roots.push(f);
        } else roots.push(...members);
        files.push(...members);
        continue;
      }
      if (!accept(f.name)) continue;
      if (kind === "cue" || kind === "m3u") {
        if (f.size > 1024 * 1024) throw Error("Descriptor too large");
        f.read = undefined;
        const lines = new TextDecoder().decode(await tjs.readFile(full)).split(/\r?\n/);
        let position = 0;
        f.positions = [];
        for (const line of lines) {
          const ref =
            kind === "cue" ? line.match(/^\s*FILE\s+"?(.+?)"?\s+\w+\s*$/i)?.[1] : line.trim();
          if (!ref || ref.startsWith("#")) continue;
          const slot = position++;
          const part = available.get(ref.replace(/^\.\//, ""));
          if (
            !part ||
            part === f ||
            /^(zip|m3u)$/.test(ext(part.name)) ||
            (kind === "cue" && ext(part.name) === "cue")
          ) {
            f.incomplete = true;
            errors.push(f.name + " • Invalid or missing reference: " + ref);
            continue;
          }
          f.positions.push(slot);
          linked.add(part);
          f.parts.push(part);
        }
        if (!f.parts.length) {
          f.incomplete = true;
          errors.push(f.name + " • No readable tracks or discs");
        }
      }
      roots.push(f);
    } catch (err) {
      if (kind !== "zip") {
        f.incomplete = true;
        roots.push(f);
      }
      failed.add(f.name);
      errors.push(f.name + " • " + String(err));
    }
  }
  for (const f of available.values())
    if (ext(f.name) !== "zip" && (linked.has(f) || accept(f.name))) files.push(f);
  return { files, roots: roots.filter((f) => !linked.has(f)), errors, failed };
}

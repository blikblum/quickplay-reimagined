import { parse } from "csv-parse/browser/esm/sync";
import { isMatch, format, parse as parseDate } from "date-fns";
export function title(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/, (the|a|an)$/, "")
    .replace(/^(the|a|an) /, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}
export const stem = (s: string) =>
  s
    .split(/[\\/]/)
    .pop()!
    .replace(/\.[^.]+$/, "");
export function details(name: string) {
  const base = stem(name);
  const labels = [...base.matchAll(/\(([^)]+)\)|\[([^\]]+)\]/g)].map((x) => x[1] || x[2]);
  const region = labels.find((x) =>
    /^(USA|Europe|Japan|World|Australia|Brazil|France|Germany|Spain|Korea|Canada|China|Italy)(, |$)/i.test(
      x,
    ),
  );
  const languages = labels.find((x) => /^[A-Za-z]{2}(,[A-Za-z]{2})*$/.test(x));
  const video = labels.find((x) => /^(ntsc|pal|secam)$/i.test(x));
  const version = labels.find((x) => /^v[0-9]/i.test(x));
  const quality = labels.find((x) => /^(?:!|b[0-9]*|bad dump|overdump|underdump)$/i.test(x));
  const revision = labels.find((x) => /^rev\s/i.test(x))?.slice(4);
  const flags = labels.filter((x) =>
    /hack|proto|demo|beta|translat|^t[-+]|^h\d*\b|virtual console|bad dump/i.test(x),
  );
  const key = title(
    base.replace(
      /\s*(?:\((?:USA|Japan|Europe|World|Australia|Brazil|France|Germany|Spain|Korea|Canada|China|Italy|Rev |Disc |Disk |PAL|NTSC|v\d)[^)]*\)|\([a-z]{2}(?:,[a-z]{2})*\)|\[!\])/gi,
      "",
    ),
  );
  return { base, key, region, languages, revision, video, version, quality, flags, labels };
}
export type Release = {
  id: string;
  group: string;
  names: string[];
  region: string;
  date: string;
  year: number | null;
  developer: string;
  publisher: string;
  tags: string;
  sha: string;
};
export function rows(csv: string, source: string) {
  const [header, ...data] = parse(csv, { bom: true, skip_empty_lines: true }) as string[][];
  if (
    header?.join() !==
      "Title,Title (exact),Title screen,Title screen (exact),ID,Region,Release date,Developer,Publisher,Tags,MD5,SHA1,SHA256,SHA512" ||
    !data.length
  )
    throw Error("Unexpected catalog format");
  return data.map((r, i): Release => {
    const [, , , , key, region, date, developer, publisher, tags, , , hash] = r;
    const pattern = ({ 4: "yyyy", 7: "yyyy-MM", 10: "yyyy-MM-dd" } as Record<number, string>)[
      date.length
    ];
    const year =
      pattern && isMatch(date, pattern)
        ? Number(format(parseDate(date, pattern, new Date()), "yyyy"))
        : null;
    // Release rows can share both the upstream ID and the same checksum.
    const id = source + ":" + i;
    // Nintendo and Tengen shipped different NES games with the same catalog key.
    const disambiguate = source === "console_nintendo_famicom_nes" && key === "tetris";
    return {
      id,
      group: source + ":" + (key || "row-" + i) + (disambiguate ? ":" + developer : ""),
      names: r.slice(0, 4).filter((x) => x && x !== "="),
      region,
      date,
      year,
      developer,
      publisher,
      tags,
      sha: hash.toLowerCase(),
    };
  });
}
function add(map: Map<string, Release[]>, key: string, r: Release) {
  if (!key) return;
  const values = map.get(key) ?? [];
  if (!values.includes(r)) values.push(r);
  map.set(key, values);
}
export function indexCatalog(data: Release[]) {
  const names = new Map<string, Release[]>(),
    hashes = new Map<string, Release[]>(),
    years = new Map<string, number>();
  for (const r of data) {
    for (const alias of r.names) add(names, title(alias), r);
    for (const tag of r.tags.matchAll(/#mamerom:([^\s]+)/g))
      for (const name of tag[1].split(">")) add(names, title(name), r);
    add(hashes, r.sha, r);
    if (r.year) years.set(r.group, Math.min(years.get(r.group) ?? Infinity, r.year));
  }
  return { names, hashes, years };
}
export async function identify(
  filename: string,
  catalog: ReturnType<typeof indexCatalog>,
  read?: () => Promise<string[]>,
) {
  const info = details(filename);
  let candidates = catalog.names.get(title(info.base)) ?? catalog.names.get(info.key) ?? [];
  if (info.region)
    candidates = candidates.filter((r) =>
      info.region!.toLowerCase().split(", ").includes(r.region.toLowerCase()),
    );
  if (info.revision)
    candidates = candidates.filter((r) => r.tags.split(/\s+/).includes("#rev:" + info.revision));
  if (info.languages && candidates.length > 1) {
    const langs = info.languages.toLowerCase().split(",");
    const matches = candidates.filter((r) =>
      langs.every((lang) =>
        r.tags
          .match(/#lang:(\S+)/)?.[1]
          .split(":")
          .includes(lang),
      ),
    );
    if (matches.length) candidates = matches;
  }
  let method = "name";
  const unique = new Set(candidates.map((x) => x.sha).filter(Boolean));
  if (read && catalog.hashes.size && (!candidates.length || unique.size > 1)) {
    for (const hash of await read()) {
      const hits = catalog.hashes.get(hash);
      if (hits) {
        const common = hits.filter((r) => candidates.includes(r));
        candidates = common.length ? common : hits;
        method = "sha256";
        break;
      }
    }
  }
  // A game may be certain even when its exact reissue remains unknown.
  const commonFact = (field: (release: Release) => string | undefined) => {
    const values = new Set(candidates.map(field));
    return values.size === 1 ? field(candidates[0]) : undefined;
  };
  const group =
    candidates.length && candidates.every((x) => x.group === candidates[0].group)
      ? candidates[0].group
      : null;
  return {
    group,
    info,
    region: group && commonFact((r) => r.region),
    languages: group && commonFact((r) => r.tags.match(/#lang:(\S+)/)?.[1]),
    revision: group && commonFact((r) => r.tags.match(/#rev:(\S+)/)?.[1]),
    method: group ? method : "unmatched",
    release: group && candidates.length === 1 ? candidates[0] : null,
    candidates: candidates.map((r) => r.id),
  };
}

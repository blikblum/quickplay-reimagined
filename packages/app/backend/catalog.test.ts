import { expect, it, vi } from "vite-plus/test";
import { custom, presets } from "../src/library";
import { identify, rows, indexCatalog } from "./catalog";

const header =
  "Title,Title (exact),Title screen,Title screen (exact),ID,Region,Release date,Developer,Publisher,Tags,MD5,SHA1,SHA256,SHA512";
function catalog(...lines: string[]) {
  return indexCatalog(rows([header, ...lines].join("\n"), "test"));
}
const data = catalog(
  "Akumajō Densetsu,=,=,=,dracula,Japan,1989-12-22,Konami,Konami,#lang:ja,,,aa,",
  "Castlevania III,=,=,=,dracula,USA,1990-10,Konami,Konami,#lang:en,,,bb,",
  "Castlevania III,=,=,=,dracula,USA,2009,Konami,Konami,#rev:1,,,cc,",
);
it("uses a shared game ID across localized releases and keeps the earliest known year", async () => {
  const read = vi.fn(async () => ["cc"]);
  const jp = await identify("Akumajo Densetsu (Japan).nes", data, read);
  expect(read).not.toHaveBeenCalled();
  const us = await identify("Castlevania III (USA).nes", data, read);
  expect(read).toHaveBeenCalledTimes(1);
  expect(us.group).toBe(jp.group);
  expect(us.release?.year).toBe(2009);
  expect(data.years.get(us.group!)).toBe(1989);
  expect((await identify("name.nes", data, read)).method).toBe("sha256");
});
it("does not guess an edition or read files with identical or absent reference checksums", async () => {
  for (const hash of ["", "aa"]) {
    const read = vi.fn(async () => ["aa"]);
    const result = await identify(
      "Game (USA).sfc",
      catalog(
        ...[1991, 1996].map((year) => "Game,=,=,=,game,USA," + year + ",Dev,Pub,,,," + hash + ","),
      ),
      read,
    );
    expect(read).not.toHaveBeenCalled();
    expect(result.group).toBe("test:game");
    expect(result.release).toBeNull();
  }
});
it("preserves ambiguous titles, custom system extensions and distinct sequels", async () => {
  const ambiguous = catalog(
    "Game,=,=,=,first,USA,1989,Dev,Pub,,,,,",
    "Game,=,=,=,second,USA,1990,Dev,Pub,,,,,",
  );
  for (const name of ["Game", "Game II", "Game (Hack)"])
    expect((await identify(name + ".nes", ambiguous)).method).toBe("unmatched");
  expect(custom(" Test ", ".BIN, Cue bin")).toEqual({ name: "Test", extensions: "bin cue" });
  expect(() => custom("Test", "../file")).toThrow();
  expect(new Set(presets.flatMap((x) => x.catalogs)).size).toBe(31);
});
it("rejects damaged downloads", () => {
  expect(() => rows("bad,data", "test")).toThrow();
});
it("keeps shared release facts when no exact revision can be proved", async () => {
  const data = catalog(
    "Example,=,=,=,ex,USA,1990,Test,Test,#lang:en,,,aa,",
    "Example,=,=,=,ex,USA,1992,Test,Test,#lang:en #rev:1,,,bb,",
  );
  const result = await identify("Example.nes", data, async () => ["unknown"]);
  expect(result.release).toBeNull();
  expect(result.languages).toBe("en");
  expect(result.region).toBe("USA");
  expect(result.revision).toBeUndefined();
});
it("prefers a named revision without reading the ROM", async () => {
  const read = vi.fn(async () => ["aa"]);
  const result = await identify("Castlevania III (USA) (Rev 1).nes", data, read);
  expect(result.release?.year).toBe(2009);
  expect(read).not.toHaveBeenCalled();
});
it("avoids hashing when the system has no reference checksums", async () => {
  const read = vi.fn(async () => ["none"]);
  await identify("Unknown.chd", indexCatalog([]), read);
  expect(read).not.toHaveBeenCalled();
});

import { expect, test } from "vite-plus/test";
import { profile } from "./profile";

test("profile subscribers see submissions and edits", async () => {
  const initial = { name: "Alex", email: "alex@example.com" };
  const edited = { ...initial, name: "Alex Morgan" };
  const updates: unknown[] = [];
  const unsubscribe = profile.subscribe((value) => updates.push(value));
  try {
    profile.set(initial);
    await Promise.resolve();
    profile.set(edited);
    await Promise.resolve();
    expect(updates).toEqual([null, initial, edited]);
    expect(profile()).toEqual(edited);
  } finally {
    unsubscribe();
    profile.set(null);
  }
});

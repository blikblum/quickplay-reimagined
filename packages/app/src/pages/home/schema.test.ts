import { expect, test } from "vite-plus/test";
import { profileSchema } from "./schema";

test("trims player details", () => {
  expect(profileSchema.parse({ name: " Alex ", email: " alex@example.com " })).toEqual({
    name: "Alex",
    email: "alex@example.com",
  });
});

test.each([
  { name: "  ", email: "alex@example.com" },
  { name: "Alex", email: "invalid" },
])("rejects invalid details %o", (values) => {
  expect(profileSchema.safeParse(values).success).toBe(false);
});

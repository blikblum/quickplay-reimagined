import { atom } from "@reatom/core";
import type { Profile } from "@/pages/home/schema";

export const profile = atom<Profile | null>(null, "profile");

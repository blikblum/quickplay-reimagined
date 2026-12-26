import { z } from "zod";

export const profileSchema = z.object({
  name: z.string().trim().min(1, "Enter your name."),
  email: z.string().trim().pipe(z.email("Enter a valid email address.")),
});

export type Profile = z.infer<typeof profileSchema>;

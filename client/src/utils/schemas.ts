import { z } from "zod";

export const authSchema = z.object({
  name: z.string().max(100, "Name must be 100 characters or fewer.").optional(),
  email: z.email().max(254),
  password: z.string().min(10, "Use at least 10 characters.").max(128),
});

export const profileSchema = z.object({
  email: z.email("Enter a valid email address.").max(254),
  currentPassword: z.string().min(10, "Use your current password."),
  newPassword: z.union([z.literal(""), z.string().min(10, "Use at least 10 characters.").max(128)]),
});

export const deleteAccountSchema = z.object({
  password: z.string().min(10, "Enter your current password."),
  confirmation: z.string().refine((value) => value === "DELETE", "Type DELETE to confirm account deletion."),
});

export const claimSchema = z.object({
  claim: z.string().trim().min(5, "Enter at least 5 characters.").max(12000, "Text must be 12,000 characters or fewer."),
});

export type AuthInput = z.infer<typeof authSchema>;
export type ProfileInput = z.infer<typeof profileSchema>;
export type DeleteAccountInput = z.input<typeof deleteAccountSchema>;
export type ClaimInput = z.infer<typeof claimSchema>;

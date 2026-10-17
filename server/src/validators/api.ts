import { z } from "zod";

const emailSchema = z.string().email().max(254).transform((value) => value.toLowerCase().trim());
const passwordSchema = z.string().min(10).max(128);

export const authBodySchema = z.object({ email: emailSchema, password: passwordSchema });
export const registerBodySchema = authBodySchema.extend({
  name: z.string({ error: "Enter your name." }).trim().min(1, "Enter your name.").max(100, "Name must be 100 characters or fewer."),
});
export const profileBodySchema = z.object({
  email: emailSchema,
  currentPassword: passwordSchema,
  newPassword: passwordSchema.optional(),
});
export const deleteAccountBodySchema = z.object({ password: passwordSchema, confirmation: z.literal("DELETE") });
export const claimBodySchema = z.object({
  claim: z.string().trim().min(5, "Enter at least 5 characters.").max(12000, "Submitted text must be 12,000 characters or fewer.")
    .superRefine((value, context) => {
      if (!/^[a-z][a-z\d+.-]*:/i.test(value)) return;
      try {
        const url = new URL(value);
        if (!["https:", "http:"].includes(url.protocol) || !url.hostname || url.username || url.password) {
          context.addIssue({ code: "custom", message: "URL submissions must use public HTTP or HTTPS without credentials. Paste relevant text if the page is inaccessible." });
        }
      } catch {
        context.addIssue({ code: "custom", message: "Enter a valid public HTTP/HTTPS URL or paste text to investigate." });
      }
    }),
});
export const imageBodySchema = z.object({
  image: z.string().regex(/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/),
  transcriptionConsented: z.boolean().default(false),
  externalAnalysisConsented: z.boolean().default(false),
});
export const reportIdSchema = z.string().regex(/^[a-f\d]{24}$/i);
export const reportQuestionSchema = z.object({
  question: z.string().trim().min(3, "Ask a question about this report.").max(1000, "Questions must be 1,000 characters or fewer."),
});
export const historyQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  verdict: z.enum(["all", "supported", "contradicted", "mixed", "inconclusive"]).default("all"),
  saved: z.enum(["all", "saved", "unsaved"]).default("all"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
}).superRefine((value, context) => {
  const parseDate = (date: string | undefined) => {
    if (!date) return null;
    const parsed = new Date(`${date}T00:00:00.000Z`);
    return Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== date ? null : parsed;
  };
  const from = parseDate(value.from);
  const to = parseDate(value.to);
  if (value.from && !from) context.addIssue({ code: "custom", path: ["from"], message: "Enter a valid start date." });
  if (value.to && !to) context.addIssue({ code: "custom", path: ["to"], message: "Enter a valid end date." });
  if (from && to && from > to) context.addIssue({ code: "custom", path: ["to"], message: "End date must be on or after the start date." });
});
export const historySaveBodySchema = z.object({ isSaved: z.boolean() });
export const savedReportBodySchema = z.object({ verificationId: reportIdSchema });

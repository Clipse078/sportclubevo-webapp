import { z } from "zod";

export const staffRoles = {
  TRAINER: "Trainer",
  ASSISTANT: "Assistenztrainer",
  PHYSIO: "Physio",
  CARE: "Betreuung",
  EQUIPMENT: "Materialwart",
} as const;
export type StaffRole = keyof typeof staffRoles;
export const roleKeys = Object.keys(staffRoles) as StaffRole[];
const id = z.string().trim().min(1).max(128);
const fields = {
  role: z.enum(["TRAINER", "ASSISTANT", "PHYSIO", "CARE", "EQUIPMENT"]),
  readDocuments: z.boolean(),
  recordAttendance: z.boolean(),
};
const target = { id, revision: z.number().int().positive() };
export const staffCommand = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), personId: id, ...fields }).strict(),
  z.object({ action: z.literal("update"), ...target, ...fields }).strict(),
  z.object({ action: z.literal("remove"), ...target }).strict(),
]);
export type StaffCommand = z.infer<typeof staffCommand>;
export type StaffRow = {
  id: string;
  revision: number;
  role: StaffRole;
  personId: string;
  name: string;
  imageUrl: string | null;
  readDocuments: boolean;
  recordAttendance: boolean;
};

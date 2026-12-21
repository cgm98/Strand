import { Info, Lightbulb, TriangleAlert, OctagonAlert, CircleCheck, CircleHelp, Bug, ListChecks, type LucideIcon } from "lucide-vue-next";
import type { callouts } from "../../lib/callouts";
export type CalloutKind = keyof typeof callouts;
export const calloutIcons: Record<CalloutKind, LucideIcon> = {
  note: Info,
  tip: Lightbulb,
  warning: TriangleAlert,
  danger: OctagonAlert,
  success: CircleCheck,
  question: CircleHelp,
  bug: Bug,
  example: ListChecks,
};

"use server";
import { z } from "zod";
import { runAction } from "../action";
import { askFibreFlow } from "../agents/chief";
import { answerLand } from "../agents/land";
import { answerEconomics } from "../agents/economics";
import { runVoiceCall } from "../agents/voice";
import { planProcurement, submitProcurementPlan } from "../agents/procurement";
import { planDispatch, submitDispatchPlan } from "../agents/dispatch";
import { runExceptionScan, runMaintenanceAgent } from "../agents/monitoring";
import { agentCtx, logActivity } from "../agents/runtime";
import { posNum } from "@/lib/schemas";

/** All AI demonstration actions. Agents are SIMULATED: rule-based, no language model, no external service. */
const Question = z.object({ question: z.string().trim().min(2, "Ask a question").max(300) });

export async function askFibreFlowAction(input: unknown) {
  return runAction("ai:view", Question, input, (ctx, d, u) => {
    const a = askFibreFlow(ctx.db, d.question, u.role);
    logActivity(agentCtx(ctx, "chief"), "chief", `Answered: “${d.question.slice(0, 80)}”`, { result: `${a.intent} · ${a.title}` });
    return a;
  });
}
export async function landQuestionAction(input: unknown) {
  return runAction("ai:view", Question, input, (ctx, d) => {
    const a = answerLand(ctx.db, d.question);
    logActivity(agentCtx(ctx, "land"), "land", `Answered land question: “${d.question.slice(0, 70)}”`, { result: a.title });
    return a;
  });
}
export async function economicsQuestionAction(input: unknown) {
  return runAction(["ai:view", "economics:view"], Question, input, (ctx, d) => {
    const a = answerEconomics(d.question);
    logActivity(agentCtx(ctx, "economics"), "economics", `Answered economics question: “${d.question.slice(0, 70)}”`, { result: a.title });
    return a;
  });
}
export async function runVoiceCallAction(input: unknown) {
  return runAction(["ai:run", "calls:write"], z.object({ scenario: z.enum(["new_farmer", "existing_farmer"]) }), input, (ctx, d) => runVoiceCall(ctx, d.scenario), { message: "Simulated call completed" });
}

const Plan = z.object({ materialId: z.string().min(1, "Select a material"), qtyKg: posNum("Quantity"), needBy: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date") });
export async function planProcurementAction(input: unknown) {
  return runAction("ai:run", Plan, input, (ctx, d) => planProcurement(ctx.db, d, ctx.now.slice(0, 10)));
}
export async function submitProcurementPlanAction(input: unknown) {
  return runAction(["ai:run", "procurement:write"], Plan, input, (ctx, d) => submitProcurementPlan(ctx, d), { message: "Plan submitted for approval — nothing is created until it is approved" });
}
const DateIn = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date") });
export async function planDispatchAction(input: unknown) {
  return runAction("ai:run", DateIn, input, (ctx, d) => planDispatch(ctx.db, d.date));
}
export async function submitDispatchPlanAction(input: unknown) {
  return runAction(["ai:run", "dispatch:write"], DateIn, input, (ctx, d) => submitDispatchPlan(ctx, d.date), { message: "Dispatch plan submitted for approval" });
}
export async function runMaintenanceAgentAction() {
  return runAction(["ai:run", "maintenance:write"], z.object({}), {}, (ctx) => runMaintenanceAgent(ctx), { message: "Maintenance rules evaluated" });
}
export async function runExceptionScanAction() {
  return runAction(["ai:run", "exceptions:write"], z.object({}), {}, (ctx) => runExceptionScan(ctx), { message: "Scan complete — drafts await your review" });
}

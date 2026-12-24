import { assign, fromPromise, setup } from "xstate";
import { z } from "zod";

export type Decision = "approve" | "reject";
export type ReviewResult =
  | { kind: "approved"; version?: number }
  | { kind: "rejected" }
  | { kind: "conflict" }
  | { kind: "already-decided" }
  | { kind: "failed" };

const apiConflict = z.object({
  status: z.literal(409),
  details: z.object({ currentVersion: z.number().optional() }).optional(),
});

function failure({ success, data }: ReturnType<typeof apiConflict.safeParse>): ReviewResult {
  if (!success) return { kind: "failed" };
  return { kind: data.details?.currentVersion === undefined ? "already-decided" : "conflict" };
}

/**
 * idle → approving | rejecting → refreshing → idle
 *
 * The server owns the proposal status. Every decision, successful or not, refreshes it before the
 * buttons can be used again.
 */
export const proposalReviewMachine = setup({
  types: {
    // SAFETY: XState type carrier. The empty object is never read as this type.
    context: {} as { result?: ReviewResult },
    // SAFETY: XState type carrier. The empty object is never read as this type.
    events: {} as { type: "APPROVE" } | { type: "REJECT" },
  },
  actors: {
    decide: fromPromise<{ status: string; version?: number }, Decision>(() =>
      Promise.reject(new Error("no decide")),
    ),
    refresh: fromPromise<void>(() => Promise.resolve()),
  },
}).createMachine({
  context: {},
  initial: "idle",
  states: {
    idle: {
      on: { APPROVE: "approving", REJECT: "rejecting" },
    },
    approving: {
      entry: assign({ result: undefined }),
      invoke: {
        src: "decide",
        input: "approve",
        onDone: {
          target: "refreshing",
          actions: assign({
            result: ({ event }) => ({ kind: "approved", version: event.output.version }),
          }),
        },
        onError: {
          target: "refreshing",
          actions: assign({ result: ({ event }) => failure(apiConflict.safeParse(event.error)) }),
        },
      },
    },
    rejecting: {
      entry: assign({ result: undefined }),
      invoke: {
        src: "decide",
        input: "reject",
        onDone: { target: "refreshing", actions: assign({ result: { kind: "rejected" } }) },
        onError: {
          target: "refreshing",
          actions: assign({ result: ({ event }) => failure(apiConflict.safeParse(event.error)) }),
        },
      },
    },
    refreshing: {
      invoke: { src: "refresh", onDone: "idle", onError: "idle" },
    },
  },
});

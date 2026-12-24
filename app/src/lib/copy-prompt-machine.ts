import { assign, fromPromise, setup } from "xstate";

export type CopyOutcome = "copied" | "repeated" | "save-failed" | "saved" | "failed";

/** One click of a copy button. Values are captured when the job is created. */
export type CopyJob = {
  /** Identifies what is copied, so a repeated click does not record a second run. */
  key: string;
  text: string;
  /** Records the run. Absent when there is nothing to save. */
  save?: () => Promise<object | void>;
  done: (outcome: CopyOutcome) => void;
};

type Context = { job?: CopyJob; write: (text: string) => Promise<void> };

/**
 * idle → copying → copied → idle
 *
 * The run is saved in the background: the clipboard already has the prompt.
 */
export const copyPromptMachine = setup({
  // SAFETY: XState type carriers. The empty objects are never read as these types.
  types: {
    context: {} as Context,
    input: {} as { write: Context["write"] },
    events: {} as { type: "COPY"; job: CopyJob },
  },
  actors: {
    write: fromPromise<void, Context>(({ input }) => input.write(input.job?.text ?? "")),
  },
  actions: {
    start: assign({ job: ({ event }) => event.job }),
    fail: ({ context }) => context.job?.done("failed"),
    finish: ({ context }) => {
      const job = context.job;
      if (!job) return;
      job.done("copied");
      // Not an invoked actor: the save must finish even if the page changes.
      job.save?.().then(
        () => job.done("saved"),
        () => job.done("save-failed"),
      );
    },
  },
  delays: { reset: 1800 },
}).createMachine({
  context: ({ input }) => ({ write: input.write }),
  initial: "idle",
  states: {
    idle: { on: { COPY: { target: "copying", actions: "start" } } },
    copying: {
      invoke: {
        src: "write",
        input: ({ context }) => context,
        onDone: { target: "copied", actions: "finish" },
        onError: { target: "idle", actions: "fail" },
      },
    },
    copied: {
      after: { reset: "idle" },
      on: {
        COPY: [
          {
            guard: ({ context, event }) => event.job.key !== context.job?.key,
            target: "copying",
            actions: "start",
          },
          // Already on the clipboard: report it without copying or saving again.
          { actions: ({ event }) => event.job.done("repeated") },
        ],
      },
    },
  },
});

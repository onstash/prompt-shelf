import { assign, fromPromise, setup } from "xstate";
import type { TemplateDraft } from "./template-draft.ts";

export type EditorSnapshot = {
  draft: TemplateDraft;
  /** The version the draft was read from. Absent only for a new template. */
  baseVersion?: number;
};

type EditorEvent =
  | { type: "CHANGE"; draft: TemplateDraft }
  | { type: "SAVE" }
  | { type: "DELETE" }
  | { type: "CANCEL" };

/**
 * editing → saved                   an existing template saves in the background
 *         → saving → saved          a new template waits for its server ID
 *         → deleted
 *         → cancelled
 *
 * Only a failed creation returns to `editing`. The caller recovers failed background writes.
 */
export const templateEditorMachine = setup({
  // SAFETY: XState type carriers. The empty objects are never read as these types.
  types: {
    context: {} as EditorSnapshot,
    input: {} as EditorSnapshot,
    events: {} as EditorEvent,
  },
  actors: {
    create: fromPromise<{ id: string }, EditorSnapshot>(() =>
      Promise.reject(new Error("no create")),
    ),
  },
  actions: {
    update: (_, _params: EditorSnapshot) => {},
    remove: () => {},
    created: (_, _params: { id: string }) => {},
    createFailed: () => {},
    cancelled: () => {},
  },
  guards: {
    isExisting: ({ context }) => context.baseVersion !== undefined,
  },
}).createMachine({
  context: ({ input }) => input,
  initial: "editing",
  states: {
    editing: {
      on: {
        CHANGE: { actions: assign({ draft: ({ event }) => event.draft }) },
        SAVE: [
          {
            guard: "isExisting",
            target: "saved",
            actions: { type: "update", params: ({ context }) => context },
          },
          { target: "saving" },
        ],
        DELETE: { guard: "isExisting", target: "deleted", actions: "remove" },
        CANCEL: "cancelled",
      },
    },
    saving: {
      invoke: {
        src: "create",
        input: ({ context }) => context,
        onDone: {
          target: "saved",
          actions: { type: "created", params: ({ event }) => ({ id: event.output.id }) },
        },
        onError: { target: "editing", actions: "createFailed" },
      },
    },
    saved: { type: "final" },
    deleted: { type: "final" },
    cancelled: { type: "final", entry: "cancelled" },
  },
});

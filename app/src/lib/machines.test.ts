import assert from "node:assert/strict";
import test from "node:test";
import { createActor, fromPromise, SimulatedClock, waitFor } from "xstate";
import { copyPromptMachine, type CopyOutcome } from "./copy-prompt-machine.ts";
import { proposalReviewMachine } from "./proposal-review-machine.ts";
import { templateEditorMachine, type EditorSnapshot } from "./template-editor-machine.ts";

const draft = { title: "T", description: "", body: "B", fields: [] };
const httpError = (status: number, details?: object) =>
  Object.assign(new Error("failed"), { status, details });

function editor(baseVersion?: number) {
  const updates: EditorSnapshot[] = [];
  let failures = 0;
  const actor = createActor(
    templateEditorMachine.provide({
      actors: { create: fromPromise(() => Promise.reject(new Error("offline"))) },
      actions: {
        update: (_, snapshot) => void updates.push(snapshot),
        createFailed: () => void (failures += 1),
      },
    }),
    { input: { draft, baseVersion } },
  ).start();
  return { actor, updates, failures: () => failures };
}

test("editor saves once, with the version the draft was read from", () => {
  const { actor, updates } = editor(4);

  actor.send({ type: "SAVE" });
  actor.send({ type: "SAVE" });

  assert.equal(actor.getSnapshot().value, "saved");
  assert.deepEqual(updates, [{ draft, baseVersion: 4 }]);
});

test("editor keeps the draft when a creation fails", async () => {
  const { actor, failures } = editor();

  actor.send({ type: "CHANGE", draft: { ...draft, title: "Changed" } });
  actor.send({ type: "SAVE" });
  await waitFor(actor, (state) => state.matches("editing"));

  assert.equal(actor.getSnapshot().context.draft.title, "Changed");
  assert.equal(failures(), 1);
});

test("editor cannot delete a template that does not exist yet", () => {
  const { actor } = editor();
  actor.send({ type: "DELETE" });
  assert.equal(actor.getSnapshot().value, "editing");
});

function copier(write: (text: string) => Promise<void>) {
  const clock = new SimulatedClock();
  const actor = createActor(copyPromptMachine, { input: { write }, clock }).start();
  return { actor, clock };
}

test("copy saves one run for repeated clicks and then resets", async () => {
  const calls: string[] = [];
  const outcomes: CopyOutcome[] = [];
  const { actor, clock } = copier(async (text) => void calls.push(`copy:${text}`));
  const job = {
    key: "a",
    text: "prompt",
    save: async () => void calls.push("save"),
    done: (outcome: CopyOutcome) => void outcomes.push(outcome),
  };

  actor.send({ type: "COPY", job });
  actor.send({ type: "COPY", job });
  await waitFor(actor, (state) => state.matches("copied"));
  actor.send({ type: "COPY", job });
  clock.increment(1800);

  assert.equal(actor.getSnapshot().value, "idle");
  assert.deepEqual(calls, ["copy:prompt", "save"]);
  assert.deepEqual(outcomes, ["copied", "saved", "repeated"]);
});

test("copy does not save when the clipboard write fails", async () => {
  let saved = false;
  const outcomes: CopyOutcome[] = [];
  const { actor } = copier(() => Promise.reject(new Error("denied")));

  actor.send({
    type: "COPY",
    job: {
      key: "a",
      text: "prompt",
      save: async () => void (saved = true),
      done: (outcome) => void outcomes.push(outcome),
    },
  });
  await waitFor(actor, (state) => state.matches("idle"));

  assert.equal(saved, false);
  assert.deepEqual(outcomes, ["failed"]);
});

test("proposal conflict refreshes before the buttons return", async () => {
  let refreshed = 0;
  const actor = createActor(
    proposalReviewMachine.provide({
      actors: {
        decide: fromPromise(() => Promise.reject(httpError(409, { currentVersion: 3 }))),
        refresh: fromPromise<void>(async () => {
          refreshed += 1;
        }),
      },
    }),
  ).start();

  actor.send({ type: "APPROVE" });
  await waitFor(actor, (state) => state.matches("idle"));

  assert.equal(refreshed, 1);
  assert.deepEqual(actor.getSnapshot().context.result, { kind: "conflict" });
});

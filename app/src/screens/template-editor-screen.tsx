import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useMachine } from "@xstate/react";
import { toast } from "sonner";
import { fromPromise } from "xstate";
import { TemplateCreator } from "@/components/template-creator";
import { api, ApiError, type Template } from "@/lib/api";
import { change, optimistic } from "@/lib/optimistic";
import { recoveredDrafts } from "@/lib/recovered-draft";
import type { TemplateField } from "@/lib/template-draft";
import { templateEditorMachine, type EditorSnapshot } from "@/lib/template-editor-machine";

type Props = {
  /** Absent for a new template. */
  templateId?: string;
  initial: EditorSnapshot;
};

const emptyField = (): TemplateField => ({
  key: "",
  label: "",
  type: "textarea",
  required: false,
  options: [],
});

export function TemplateEditorScreen({ templateId, initial }: Props) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const openTemplate = (id: string) =>
    void navigate({ to: "/templates/$templateId", params: { templateId: id } });

  const openEditor = (id: string) =>
    void navigate({ to: "/templates/$templateId/edit", params: { templateId: id } });
  const openShelf = () => void navigate({ to: "/templates" });

  const update = (id: string, snapshot: EditorSnapshot) => {
    const { draft, baseVersion = 0 } = snapshot;
    const apply = (template: Template): Template =>
      template.id === id ? { ...template, ...draft, version: baseVersion + 1 } : template;
    const toastId = `save-${id}`;

    optimistic(
      queryClient,
      [
        change(["templates"], (list: Template[]) => list.map(apply)),
        change(["templates", id], apply),
      ],
      () => api.updateTemplate(id, draft, baseVersion),
      () => {
        toast.success("Template updated", { id: toastId });
        openTemplate(id);
      },
    ).then(
      () => void queryClient.invalidateQueries({ queryKey: ["templates", id, "revisions"] }),
      (error) => {
        recoveredDrafts.set(id, snapshot);
        toast.error(
          error instanceof ApiError && error.status === 409
            ? "Not saved: this template changed somewhere else. Restore your draft to copy your changes."
            : "Could not save this template",
          {
            id: toastId,
            duration: Number.POSITIVE_INFINITY,
            action: { label: "Restore draft", onClick: () => openEditor(id) },
          },
        );
      },
    );
  };

  const remove = (id: string) => {
    optimistic(
      queryClient,
      [change(["templates"], (list: Template[]) => list.filter((t) => t.id !== id))],
      () => api.deleteTemplate(id),
      () => {
        toast.success("Template deleted", { id: `delete-${id}` });
        openShelf();
      },
    ).catch(() => toast.error("Could not delete this template", { id: `delete-${id}` }));
  };

  const [state, send] = useMachine(
    templateEditorMachine.provide({
      actors: {
        create: fromPromise(async ({ input }) => {
          const saved = await api.createTemplate(input.draft);
          await queryClient.invalidateQueries({ queryKey: ["templates"] });
          return saved;
        }),
      },
      actions: {
        update: (_, snapshot) => update(templateId ?? "", snapshot),
        remove: () => remove(templateId ?? ""),
        created: (_, { id }) => {
          toast.success("Template created");
          void api.trackProductEvent("template_created", id).catch(() => undefined);
          openTemplate(id);
        },
        createFailed: () => void toast.error("Could not save this template"),
        cancelled: () => {
          if (templateId) openTemplate(templateId);
          else openShelf();
        },
      },
    }),
    { input: initial },
  );

  return (
    <TemplateCreator
      draft={state.context.draft}
      mode={templateId ? "edit" : "create"}
      setDraft={(draft) => send({ type: "CHANGE", draft })}
      onCancel={() => send({ type: "CANCEL" })}
      onSave={() => send({ type: "SAVE" })}
      onDelete={templateId ? () => send({ type: "DELETE" }) : undefined}
      activity={state.matches("editing") ? "idle" : state.matches("saving") ? "saving" : "leaving"}
      emptyField={emptyField}
    />
  );
}

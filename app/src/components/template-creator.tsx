import { useRef, useState } from "react";
import { Eraser, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TemplateFieldEditor } from "@/components/template-field-editor";
import type { TemplateDraft, TemplateField } from "@/lib/template-draft";

type Props = {
  draft: TemplateDraft;
  mode: "create" | "edit";
  setDraft: (draft: TemplateDraft) => void;
  onCancel: () => void;
  onSave: () => void;
  onDelete?: () => void;
  emptyField: () => TemplateField;
  activity?: "idle" | "saving" | "leaving";
};

export function TemplateCreator({
  draft,
  mode,
  setDraft,
  onCancel,
  onSave,
  onDelete,
  emptyField,
  activity = "idle",
}: Props) {
  const busy = activity !== "idle";
  const fieldMemory = useRef(new Map(draft.fields.map((field) => [field.key, field] as const)));
  const [submitted, setSubmitted] = useState(false);
  const clearPromptRef = useRef<HTMLButtonElement>(null);
  const titleError = submitted && !draft.title.trim();
  const bodyError = submitted && !draft.body.trim();
  const fieldError =
    submitted && draft.fields.some((field) => !field.key.trim() || !field.label.trim());
  const keys = draft.fields.map((field) => field.key.trim());
  const duplicateKeys = submitted && new Set(keys).size !== keys.length;

  const updateBody = (body: string) => {
    for (const field of draft.fields) fieldMemory.current.set(field.key, field);

    const keys = [...body.matchAll(/{{\s*([\w-]+)\s*}}/g)].map((match) => match[1]);
    const fields = [...new Set(keys)].map((key) => {
      const existing =
        draft.fields.find((field) => field.key === key) ?? fieldMemory.current.get(key);
      if (existing) return existing;
      return {
        ...emptyField(),
        key,
        label: key.replace(/[-_]+/g, " ").replace(/\b\w/g, (character) => character.toUpperCase()),
        required: true,
      };
    });
    setDraft({ ...draft, body, fields });
  };

  const isEditing = mode === "edit";
  const clearDraft = () => {
    fieldMemory.current.clear();
    setDraft({ title: "", description: "", body: "", fields: [] });
  };

  return (
    <form
      className="mx-auto max-w-7xl px-5 py-10"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setSubmitted(true);
        if (!draft.title.trim()) {
          event.currentTarget.querySelector<HTMLInputElement>("#template-title")?.focus();
          return;
        }
        if (!draft.body.trim()) {
          event.currentTarget.querySelector<HTMLTextAreaElement>("#template-body")?.focus();
          return;
        }
        const invalidField = draft.fields.find((field) => !field.key.trim() || !field.label.trim());
        if (invalidField) {
          document.getElementById(`field-${invalidField.key}-label`)?.focus();
          return;
        }
        if (new Set(keys).size !== keys.length) {
          document.getElementById("template-body")?.focus();
          return;
        }
        onSave();
      }}
    >
      <section className="mb-9 max-w-3xl">
        <h1 className="break-words text-4xl font-semibold tracking-[-.055em] [overflow-wrap:anywhere] sm:text-5xl">
          {isEditing ? "Edit template" : "Create template"}
        </h1>
        <p className="mt-4 text-lg leading-8 text-muted-foreground">
          Write the prompt once. Fields appear automatically as you add variables such as{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 text-base">{"{{topic}}"}</code>.
        </p>
      </section>

      <div className="grid min-w-0 items-stretch gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(320px,.8fr)]">
        <Card className="min-w-0 overflow-hidden border-black/[.08] bg-white shadow-sm">
          <CardHeader className="border-b bg-white/60 px-6 py-4">
            <CardTitle className="text-base">Template details</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-6 px-4 !py-7 sm:px-6">
            <div className="flex flex-col gap-2">
              <Label htmlFor="template-title">Template name</Label>
              <Input
                id="template-title"
                aria-invalid={titleError || undefined}
                aria-describedby={titleError ? "template-title-error" : undefined}
                value={draft.title}
                onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                placeholder="e.g. Clear first draft"
              />
              {titleError ? (
                <p id="template-title-error" className="text-sm text-destructive">
                  Enter a template name.
                </p>
              ) : null}
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="template-description">Description</Label>
              <Input
                id="template-description"
                value={draft.description}
                onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                placeholder="What will this help someone do?"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="template-body">Prompt instructions</Label>
              <p className="text-xs leading-5 text-muted-foreground">
                Wrap each answer in braces, such as{" "}
                <code className="rounded bg-muted px-1.5 py-0.5">{"{{audience}}"}</code>. Its field
                appears automatically.
              </p>
              <Textarea
                id="template-body"
                aria-invalid={bodyError || duplicateKeys || undefined}
                aria-describedby={bodyError || duplicateKeys ? "template-body-error" : undefined}
                purpose="document"
                value={draft.body}
                onChange={(event) => updateBody(event.target.value)}
                placeholder={"Write a concise summary for {{audience}} in a {{tone}} tone."}
              />
              {bodyError || duplicateKeys ? (
                <p id="template-body-error" className="text-sm text-destructive">
                  {bodyError ? "Enter prompt instructions." : "Field keys must be unique."}
                </p>
              ) : null}
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0 overflow-hidden border-black/[.08] bg-white shadow-sm">
          <CardHeader className="border-b bg-white/60 px-6 py-4">
            <CardTitle className="text-base">Prompt fields</CardTitle>
          </CardHeader>
          <CardContent className="px-4 !py-7 sm:px-6">
            <TemplateFieldEditor
              draft={{ fields: draft.fields }}
              showErrors={fieldError}
              setDraft={(next) => setDraft({ ...draft, ...next })}
            />
          </CardContent>
        </Card>
      </div>

      <div className="contents lg:mt-5 lg:flex lg:items-center lg:gap-2 lg:rounded-xl lg:border lg:border-black/[.08] lg:bg-white lg:p-3 lg:shadow-sm">
        {isEditing ? (
          <div className="mt-5 flex flex-wrap gap-2 lg:mt-0">
            <AlertDialog>
              <AlertDialogTrigger
                render={<Button type="button" variant="destructive" disabled={busy} />}
              >
                <Eraser data-icon="inline-start" /> Clear
              </AlertDialogTrigger>
              <AlertDialogContent initialFocus={clearPromptRef}>
                <AlertDialogHeader>
                  <AlertDialogTitle>What do you want to clear?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Clear only the prompt instructions and their fields, or also the template name
                    and description. The saved template does not change until you save.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction variant="destructive" onClick={clearDraft}>
                    Clear all
                  </AlertDialogAction>
                  <AlertDialogAction ref={clearPromptRef} onClick={() => updateBody("")}>
                    Clear prompt only
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            {isEditing && onDelete ? (
              <AlertDialog>
                <AlertDialogTrigger
                  render={<Button type="button" variant="outline" disabled={busy} />}
                >
                  <Trash2 data-icon="inline-start" /> Delete template
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete this template?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This permanently deletes the template, its versions, and saved runs. This
                      action cannot be undone.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction variant="destructive" onClick={onDelete}>
                      Delete template
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            ) : null}
          </div>
        ) : null}
        <div
          data-sticky-actions
          className="mt-5 flex justify-end gap-2 rounded-xl border border-black/[.08] bg-white p-3 shadow-sm max-lg:sticky max-lg:bottom-[max(0.5rem,env(safe-area-inset-bottom))] max-lg:z-[5] lg:mt-0 lg:ml-auto lg:border-0 lg:p-0 lg:shadow-none"
        >
          <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {activity === "saving" ? "Saving…" : isEditing ? "Save changes" : "Create template"}
          </Button>
        </div>
      </div>
    </form>
  );
}

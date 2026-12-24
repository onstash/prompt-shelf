import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Header } from "@/components/header";
import { Button } from "@/components/ui/button";
import { TemplateDetail } from "@/components/template-detail";
import { TemplateDetailSkeleton } from "@/components/template-detail-skeleton";
import { TemplateWorkspace } from "@/components/template-workspace";
import { api, type Template } from "@/lib/api";
import { compilePrompt } from "@/lib/compile-prompt";
import { missingRequiredFields } from "@/lib/template-draft";
import { recoveredDrafts } from "@/lib/recovered-draft";
import { authClient } from "@/lib/auth";
import type { TemplateDraft } from "@/lib/template-draft";
import { useCopyPrompt } from "@/lib/use-copy-prompt";
import { TemplateEditorScreen } from "@/screens/template-editor-screen";

type Props = {
  templates: Template[];
  mode: "view" | "create" | "edit";
  initialTemplateId?: string;
  fromTemplateId?: string;
};
type Values = Record<string, string>;

const emptyDraft: TemplateDraft = { title: "", description: "", body: "", fields: [] };

const toDraft = ({ title, description, body, fields }: Template): TemplateDraft => ({
  title,
  description,
  body,
  fields,
});

const emptyValues = (template?: Template) =>
  Object.fromEntries((template?.fields ?? []).map((field) => [field.key, ""]));

export function TemplateScreen({ templates, mode, initialTemplateId, fromTemplateId }: Props) {
  const navigate = useNavigate();
  const requested = templates.find((template) => template.id === initialTemplateId);
  const selectedTemplateId =
    mode === "create"
      ? ""
      : mode === "edit"
        ? (initialTemplateId ?? "")
        : ((requested ?? templates[0])?.id ?? "");

  const selectTemplate = (id: string) => {
    void navigate({ to: "/templates/$templateId", params: { templateId: id } });
  };
  const shellProps = {
    templates,
    selectedTemplateId,
    onSelectTemplate: selectTemplate,
    onCreateTemplate: () => void navigate({ to: "/templates/new" }),
    onSignOut: () => void authClient.signOut(),
  };

  const source = templates.find((template) => template.id === fromTemplateId);

  return (
    <>
      <Header {...shellProps} />
      <TemplateWorkspace {...shellProps}>
        {mode === "create" ? (
          <TemplateEditorScreen initial={{ draft: source ? toDraft(source) : emptyDraft }} />
        ) : mode === "edit" ? (
          <EditTemplate templateId={selectedTemplateId} />
        ) : (
          <ViewTemplate
            key={selectedTemplateId}
            templateId={selectedTemplateId}
            initialValues={emptyValues(requested ?? templates[0])}
          />
        )}
      </TemplateWorkspace>
    </>
  );
}

/** The editor mounts only with a freshly read template, so the draft always has its version. */
function EditTemplate({ templateId }: { templateId: string }) {
  const navigate = useNavigate();
  const [recovered] = useState(() => recoveredDrafts.get(templateId));
  useEffect(() => void recoveredDrafts.delete(templateId), [templateId]);
  const template = useQuery({
    queryKey: ["templates", templateId],
    queryFn: () => api.getTemplate(templateId),
    refetchOnMount: "always",
  });

  if (!template.isFetchedAfterMount) return <TemplateDetailSkeleton />;

  if (!template.data) {
    return (
      <main className="mx-auto max-w-7xl px-5 py-20">
        <h1 className="text-2xl font-semibold">Template not found</h1>
        <p className="mt-2 text-muted-foreground">
          It may have been deleted or you may not have access to it.
        </p>
        <Button className="mt-6" onClick={() => void navigate({ to: "/templates" })}>
          Back to my shelf
        </Button>
      </main>
    );
  }

  return (
    <TemplateEditorScreen
      key={templateId}
      templateId={templateId}
      initial={recovered ?? { draft: toDraft(template.data), baseVersion: template.data.version }}
    />
  );
}

function ViewTemplate({
  templateId,
  initialValues,
}: {
  templateId: string;
  initialValues: Values;
}) {
  const navigate = useNavigate();
  const [values, setValues] = useState<Values>(initialValues);
  const { copy, copied, copying } = useCopyPrompt();
  const openedTemplateIds = useRef(new Set<string>());
  const startedTemplateIds = useRef(new Set<string>());
  const track = (name: "template_opened" | "form_started" | "prompt_copied", id: string) => {
    void api.trackProductEvent(name, id).catch(() => undefined);
  };

  const templateQuery = useQuery({
    queryKey: ["templates", templateId],
    queryFn: () => api.getTemplate(templateId),
  });
  const template = templateQuery.data;

  useEffect(() => {
    if (!template || openedTemplateIds.current.has(template.id)) return;
    openedTemplateIds.current.add(template.id);
    track("template_opened", template.id);
  }, [template]);

  if (templateQuery.isPending) return <TemplateDetailSkeleton />;

  if (templateQuery.isError || !template) {
    return (
      <main className="mx-auto max-w-7xl px-5 py-20">
        <h1 className="text-2xl font-semibold">Could not load this template</h1>
        <p className="mt-2 text-muted-foreground">Try refreshing or choose another template.</p>
      </main>
    );
  }

  const { segments } = compilePrompt(
    template.body,
    Object.fromEntries(
      template.fields.map((field) => [field.key, values[field.key] || `[${field.label}]`]),
    ),
  );
  const ready = missingRequiredFields(template.fields, values).length === 0;

  const editTemplate = () =>
    void navigate(
      template.isExample
        ? { to: "/templates/new", search: { from: template.id } }
        : { to: "/templates/$templateId/edit", params: { templateId: template.id } },
    );

  return (
    <TemplateDetail
      template={template}
      segments={segments}
      values={values}
      update={(key, value) => {
        if (!startedTemplateIds.current.has(template.id)) {
          startedTemplateIds.current.add(template.id);
          track("form_started", template.id);
        }
        setValues((current) => ({ ...current, [key]: value }));
      }}
      copied={copied}
      copying={copying}
      onCopy={(afterCopy) => {
        if (!ready) return void toast.error("Complete the required fields first");
        copy({
          key: JSON.stringify([template.id, template.version, values]),
          text: compilePrompt(template.body, values).text,
          save: template.isExample
            ? undefined
            : () => api.createRun(template.id, template.version, values),
          onCopied: () => track("prompt_copied", template.id),
          afterCopy,
        });
      }}
      onAddToShelf={template.isExample ? editTemplate : undefined}
      onClearAnswers={() => setValues(emptyValues(template))}
      onEdit={editTemplate}
      variant={template.isExample ? "example" : "owned"}
    />
  );
}

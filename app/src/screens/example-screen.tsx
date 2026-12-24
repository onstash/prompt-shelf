import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { TemplateDetail } from "@/components/template-detail";
import { TemplateDetailSkeleton } from "@/components/template-detail-skeleton";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { compilePrompt } from "@/lib/compile-prompt";
import { missingRequiredFields } from "@/lib/template-draft";
import { useCopyPrompt } from "@/lib/use-copy-prompt";

type Props = { onBack: () => void; onUseExample: () => void };

export function ExampleScreen({ onBack, onUseExample }: Props) {
  const example = useQuery({
    queryKey: ["examples", "clear-first-draft"],
    queryFn: () => api.getExample("clear-first-draft"),
  });
  const [values, setValues] = useState<Record<string, string>>({});
  const { copy, copied, copying } = useCopyPrompt();
  const formStarted = useRef(false);
  const opened = useRef(false);
  const track = (name: "template_opened" | "form_started" | "prompt_copied") => {
    void api.trackProductEvent(name, "clear-first-draft").catch(() => undefined);
  };
  useEffect(() => {
    if (!example.data || opened.current) return;
    opened.current = true;
    track("template_opened");
  }, [example.data]);

  if (example.isPending) return <TemplateDetailSkeleton variant="example" />;

  if (example.isError) {
    return <main className="mx-auto max-w-7xl px-5 py-20">Could not load the example.</main>;
  }

  const { segments } = compilePrompt(
    example.data.body,
    Object.fromEntries(
      example.data.fields.map((field) => [field.key, values[field.key] || `[${field.label}]`]),
    ),
  );

  return (
    <>
      <div className="mx-auto max-w-7xl px-5 pt-6">
        <Button variant="ghost" onClick={onBack}>
          <ArrowLeft data-icon="inline-start" /> Back
        </Button>
      </div>
      <TemplateDetail
        template={example.data}
        segments={segments}
        values={values}
        update={(key, value) => {
          if (!formStarted.current) {
            formStarted.current = true;
            track("form_started");
          }
          setValues((current) => ({ ...current, [key]: value }));
        }}
        copied={copied}
        copying={copying}
        onCopy={(afterCopy) => {
          if (missingRequiredFields(example.data.fields, values).length > 0) {
            return void toast.error("Complete the required fields first");
          }
          copy({
            key: JSON.stringify(values),
            text: compilePrompt(example.data.body, values).text,
            onCopied: () => track("prompt_copied"),
            afterCopy,
          });
        }}
        onAddToShelf={onUseExample}
        onClearAnswers={() => setValues({})}
        onEdit={onUseExample}
        variant="example"
      />
    </>
  );
}

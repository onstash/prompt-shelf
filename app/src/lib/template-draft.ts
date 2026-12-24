export type FieldType = "text" | "textarea" | "select" | "number";
export type TemplateField = {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: string[];
};
export type TemplateDraft = {
  title: string;
  description: string;
  body: string;
  fields: TemplateField[];
};

export function missingRequiredFields(fields: TemplateField[], values: Record<string, string>) {
  return fields.filter((field) => field.required && !values[field.key]?.trim());
}

import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { privatePageHead } from "@/lib/seo";
import { ShelfScreen } from "@/screens/shelf-screen";

export const Route = createFileRoute("/templates/new")({
  validateSearch: z.object({ from: z.string().optional().catch(undefined) }),
  head: () => privatePageHead("New Template | Prompt Shelf"),
  component: NewTemplateRoute,
});

function NewTemplateRoute() {
  const { from } = Route.useSearch();
  return <ShelfScreen mode="create" fromTemplateId={from} />;
}

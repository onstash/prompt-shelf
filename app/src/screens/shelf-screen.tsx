import { useQuery } from "@tanstack/react-query";
import { AuthScreen } from "@/screens/auth-screen";
import { TemplateDetailSkeleton } from "@/components/template-detail-skeleton";
import { PageContainer } from "@/containers/page-container";
import { api } from "@/lib/api";
import { authClient } from "@/lib/auth";
import { TemplateScreen } from "@/screens/template-screen";

type Props = {
  initialTemplateId?: string;
  mode?: "view" | "create" | "edit";
  /** Prefills a new template from an existing one. */
  fromTemplateId?: string;
};

export function ShelfScreen({ initialTemplateId, mode = "view", fromTemplateId }: Props) {
  const session = authClient.useSession();
  const templatesQuery = useQuery({
    queryKey: ["templates"],
    queryFn: api.listTemplates,
    enabled: Boolean(session.data),
  });

  if (session.isPending) {
    return (
      <PageContainer>
        <main
          className="flex min-h-dvh items-center justify-center text-sm text-muted-foreground"
          role="status"
        >
          Loading session…
        </main>
      </PageContainer>
    );
  }

  if (!session.data) {
    return (
      <PageContainer>
        <AuthScreen />
      </PageContainer>
    );
  }

  if (templatesQuery.isPending) {
    return (
      <PageContainer>
        <TemplateDetailSkeleton />
      </PageContainer>
    );
  }

  if (templatesQuery.isError) {
    return (
      <PageContainer>
        <main className="mx-auto max-w-7xl px-5 py-20">
          <h1 className="text-2xl font-semibold">Could not load Prompt Shelf</h1>
          <p className="mt-2 text-muted-foreground">Try refreshing this page.</p>
        </main>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <TemplateScreen
        key={`${mode}-${initialTemplateId ?? fromTemplateId ?? "shelf"}`}
        templates={templatesQuery.data}
        mode={mode}
        initialTemplateId={initialTemplateId}
        fromTemplateId={fromTemplateId}
      />
    </PageContainer>
  );
}

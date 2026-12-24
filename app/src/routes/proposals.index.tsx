import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { ShelfLayout } from "@/components/shelf-layout";
import { ProposalStatusBadge } from "@/components/proposal-status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PageContainer } from "@/containers/page-container";
import { api, type ProposalListStatus, type ProposalSummary } from "@/lib/api";
import { getSessionStatus } from "@/lib/auth.functions";
import { privatePageHead } from "@/lib/seo";
import { cn } from "@/lib/utils";

const STATUS_TABS: Array<{ value: ProposalListStatus; label: string }> = [
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "conflict", label: "Conflict" },
  { value: "all", label: "All" },
];

const searchSchema = z.object({
  status: z
    .enum(["pending", "approved", "rejected", "conflict", "all"])
    .optional()
    .catch(undefined),
});

export const Route = createFileRoute("/proposals/")({
  head: () => privatePageHead("Proposed edits | Prompt Shelf"),
  validateSearch: searchSchema,
  beforeLoad: async () => {
    const session = await getSessionStatus();
    if (session.status === "signed-out") throw redirect({ to: "/login" });
  },
  component: ProposalsRoute,
});

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function describe(proposal: ProposalSummary): string {
  const origin =
    proposal.kind === "create" ? "New template" : `Based on version ${proposal.baseVersion}`;
  const applied =
    proposal.status === "approved" && proposal.kind === "update"
      ? ` · Applied as version ${proposal.appliedVersion}`
      : "";
  return `${origin}${applied} · ${dateFormat.format(new Date(proposal.createdAt))}`;
}

const EMPTY_MESSAGE: Record<ProposalListStatus, string> = {
  pending: "Nothing is waiting for your review.",
  approved: "No approved edits yet.",
  rejected: "No rejected edits.",
  conflict: "No conflicts.",
  all: "No AI app has proposed an edit yet.",
};

function ProposalsRoute() {
  const status = Route.useSearch().status ?? "pending";
  const proposals = useQuery({
    queryKey: ["proposals", status],
    queryFn: () => api.listProposals(status),
  });

  return (
    <PageContainer>
      <ShelfLayout>
        <main className="mx-auto flex max-w-2xl flex-col gap-6 px-5 py-6 sm:py-10">
          <header className="flex flex-col gap-2">
            <h1 className="text-2xl font-semibold text-balance">Proposed edits</h1>
            <p className="max-w-prose text-sm leading-6 text-muted-foreground">
              AI apps can suggest changes to your prompts. Nothing changes until you approve it.
            </p>
          </header>
          {/* One row that scrolls sideways on narrow screens. Padding keeps focus rings unclipped. */}
          <nav aria-label="Filter by status" className="-m-1 flex gap-1 overflow-x-auto p-1">
            {STATUS_TABS.map((tab) => {
              const active = tab.value === status;
              return (
                <Link
                  key={tab.value}
                  to="/proposals"
                  search={{ status: tab.value }}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    buttonVariants({ variant: active ? "secondary" : "ghost", size: "sm" }),
                    "min-h-11 shrink-0 px-3",
                  )}
                >
                  {tab.label}
                </Link>
              );
            })}
          </nav>
          {proposals.isPending ? (
            <div role="status" className="flex flex-col gap-3">
              <span className="sr-only">Loading proposed edits…</span>
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : null}
          {proposals.isError ? (
            <div className="flex flex-col items-start gap-3">
              <p role="alert" className="text-sm text-destructive">
                Could not load proposed edits.
              </p>
              <Button variant="outline" onClick={() => void proposals.refetch()}>
                Try again
              </Button>
            </div>
          ) : null}
          {proposals.data?.proposals.length === 0 ? (
            <p className="rounded-lg border border-dashed px-5 py-10 text-center text-sm text-muted-foreground">
              {EMPTY_MESSAGE[status]}
            </p>
          ) : null}
          <ul className="flex flex-col gap-3 empty:hidden">
            {proposals.data?.proposals.map((proposal) => (
              <li
                key={proposal.id}
                className="relative flex flex-col gap-2 rounded-lg border bg-card p-4 transition-colors duration-150 has-focus-visible:border-ring has-focus-visible:ring-3 has-focus-visible:ring-ring/50 sm:p-5 [@media(hover:hover)]:hover:bg-muted/50"
              >
                <div className="flex items-start justify-between gap-3">
                  {/* The link's overlay makes the whole card the target. */}
                  <Link
                    to="/proposals/$proposalId"
                    params={{ proposalId: proposal.id }}
                    className="min-w-0 font-medium break-words outline-none after:absolute after:inset-0"
                  >
                    {proposal.title}
                  </Link>
                  {status === "all" ? <ProposalStatusBadge status={proposal.status} /> : null}
                </div>
                <p className="text-sm leading-6 text-muted-foreground">{describe(proposal)}</p>
              </li>
            ))}
          </ul>
        </main>
      </ShelfLayout>
    </PageContainer>
  );
}

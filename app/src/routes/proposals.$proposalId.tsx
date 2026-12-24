import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, redirect, useParams } from "@tanstack/react-router";
import { ChevronLeft, TriangleAlert } from "lucide-react";
import { useMachine } from "@xstate/react";
import { fromPromise } from "xstate";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ProposalStatusBadge } from "@/components/proposal-status-badge";
import { cn } from "@/lib/utils";
import { PageContainer } from "@/containers/page-container";
import { BodyDiff, DiffSummary, FieldDiff, MetadataDiff } from "@/components/proposal-diff-view";
import { ShelfLayout } from "@/components/shelf-layout";
import { api, type ProposalDiff, type ProposalSummary } from "@/lib/api";
import { change, optimistic } from "@/lib/optimistic";
import { getSessionStatus } from "@/lib/auth.functions";
import { proposalReviewMachine, type ReviewResult } from "@/lib/proposal-review-machine";
import { privatePageHead } from "@/lib/seo";

export const Route = createFileRoute("/proposals/$proposalId")({
  head: () => privatePageHead("Review proposed edit | Prompt Shelf"),
  beforeLoad: async () => {
    const session = await getSessionStatus();
    if (session.status === "signed-out") throw redirect({ to: "/login" });
  },
  component: ProposalRoute,
});

/** What the footer says once there is something to report. */
function outcomeMessage(proposal: ProposalSummary, result?: ReviewResult) {
  if (result?.kind === "failed") {
    return "Could not record your decision. Owner or admin access is required.";
  }
  if (result?.kind === "already-decided") return "This proposal has already been decided.";
  switch (proposal.status) {
    case "approved": {
      if (proposal.kind === "create") return "Template created.";
      const version =
        proposal.appliedVersion ?? (result?.kind === "approved" ? result.version : undefined);
      return version ? `Applied as version ${version}.` : "Approved.";
    }
    case "rejected":
      return "Proposal rejected. Nothing changed.";
    case "conflict":
      return "This template changed since the proposal was made, so it was not applied.";
    case "pending":
      return null;
  }
}

const backLink = (
  <Link
    to="/proposals"
    search={{ status: "pending" }}
    className="inline-flex min-h-11 w-fit items-center gap-1 rounded-sm text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-4"
  >
    <ChevronLeft className="size-4" aria-hidden="true" />
    All proposed edits
  </Link>
);

function ProposalRoute() {
  const { proposalId } = useParams({ from: "/proposals/$proposalId" });
  return <ProposalReview key={proposalId} proposalId={proposalId} />;
}

function ProposalReview({ proposalId }: { proposalId: string }) {
  const queryClient = useQueryClient();
  const detail = useQuery({
    queryKey: ["proposals", proposalId, "diff"],
    queryFn: () => api.getProposalDiff(proposalId),
  });

  const [review, send] = useMachine(
    proposalReviewMachine.provide({
      actors: {
        decide: fromPromise(({ input }) =>
          optimistic(
            queryClient,
            [
              change(
                ["proposals", proposalId, "diff"],
                (data: { proposal: ProposalSummary; diff: ProposalDiff }): typeof data => ({
                  ...data,
                  proposal: {
                    ...data.proposal,
                    status: input === "approve" ? "approved" : "rejected",
                  },
                }),
              ),
              change(["proposals", "pending"], (data: { proposals: ProposalSummary[] }) => ({
                proposals: data.proposals.filter((item) => item.id !== proposalId),
              })),
            ],
            () => api.decideProposal(proposalId, input),
          ),
        ),
        refresh: fromPromise(async () => {
          await queryClient.invalidateQueries({ queryKey: ["proposals"] });
        }),
      },
    }),
  );

  if (detail.isPending || detail.isError) {
    return (
      <PageContainer>
        <ShelfLayout>
          <main className="mx-auto flex max-w-2xl flex-col gap-6 px-5 py-6 sm:py-10">
            {backLink}
            {detail.isPending ? (
              <div role="status" className="flex flex-col gap-6">
                <span className="sr-only">Loading proposed edit…</span>
                <Skeleton className="h-8 w-2/3" />
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-64 w-full" />
              </div>
            ) : (
              <div className="flex flex-col items-start gap-3">
                <p role="alert" className="text-sm text-destructive">
                  This proposed edit could not be loaded.
                </p>
                <Button variant="outline" onClick={() => void detail.refetch()}>
                  Try again
                </Button>
              </div>
            )}
          </main>
        </ShelfLayout>
      </PageContainer>
    );
  }

  const { proposal, diff } = detail.data;
  const pending = !review.matches("idle");
  const decided = proposal.status !== "pending";
  const message = review.matches("approving")
    ? "Applying…"
    : review.matches("rejecting")
      ? "Rejecting…"
      : outcomeMessage(proposal, review.context.result);
  const failed = proposal.status === "conflict" || review.context.result?.kind === "failed";
  const unchangedText = diff.body.every((line) => line.kind === "same");

  return (
    <PageContainer>
      <ShelfLayout>
        <main className="mx-auto flex max-w-2xl flex-col gap-6 px-5 pt-6 sm:pt-10">
          {backLink}

          <header className="flex flex-col gap-2">
            <h1 className="text-2xl font-semibold text-balance break-words">{proposal.title}</h1>
            <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <ProposalStatusBadge status={proposal.status} />
              {proposal.kind === "create"
                ? "New template"
                : `Based on version ${proposal.baseVersion}`}
            </p>
          </header>

          {diff.breaking ? (
            <Alert variant="destructive">
              <TriangleAlert aria-hidden="true" />
              <AlertDescription>
                This edit removes or changes fields. Saved answers may stop matching the template.
              </AlertDescription>
            </Alert>
          ) : null}

          <section aria-labelledby="body-heading" className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <h2 id="body-heading" className="font-medium">
                Prompt text
              </h2>
              {unchangedText ? (
                <p className="text-sm text-muted-foreground">No changes to the prompt text.</p>
              ) : (
                <DiffSummary
                  body={diff.body}
                  addedTokens={diff.addedTokens}
                  removedTokens={diff.removedTokens}
                />
              )}
            </div>
            <BodyDiff lines={diff.body} />
          </section>

          {diff.metadata.length > 0 ? (
            <section aria-labelledby="meta-heading" className="flex flex-col gap-3">
              <h2 id="meta-heading" className="font-medium">
                Details
              </h2>
              <MetadataDiff changes={diff.metadata} />
            </section>
          ) : null}

          {diff.fields.length > 0 ? (
            <section aria-labelledby="fields-heading" className="flex flex-col gap-3">
              <h2 id="fields-heading" className="font-medium">
                Fields
              </h2>
              <FieldDiff changes={diff.fields} />
            </section>
          ) : null}

          {/* The outcome replaces the buttons in place, so it appears where the user just tapped. */}
          <div
            data-sticky-actions
            className="sticky bottom-0 z-[5] -mx-5 flex flex-col gap-3 border-t bg-background px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:mx-0 sm:flex-row sm:items-center sm:px-0"
          >
            <p
              role="status"
              className={cn(
                "text-sm empty:hidden",
                failed ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {message}
            </p>
            {decided ? (
              proposal.status === "approved" && proposal.templateId && !pending ? (
                <Link
                  to="/templates/$templateId"
                  params={{ templateId: proposal.templateId }}
                  className={cn(buttonVariants({ variant: "outline", size: "lg" }), "sm:ml-auto")}
                >
                  View template
                </Link>
              ) : null
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:ml-auto sm:flex">
                <Button
                  size="lg"
                  variant="outline"
                  disabled={pending}
                  onClick={() => send({ type: "REJECT" })}
                >
                  Reject
                </Button>
                <Button
                  size="lg"
                  aria-busy={pending}
                  disabled={pending}
                  onClick={() => send({ type: "APPROVE" })}
                >
                  {proposal.kind === "create" ? "Create template" : "Approve and apply"}
                </Button>
              </div>
            )}
          </div>
        </main>
      </ShelfLayout>
    </PageContainer>
  );
}

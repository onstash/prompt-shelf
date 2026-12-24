import { Badge } from "@/components/ui/badge";
import type { ProposalSummary } from "@/lib/api";

const STATUS: Record<
  ProposalSummary["status"],
  { label: string; variant: "default" | "secondary" | "outline" | "destructive" }
> = {
  pending: { label: "Pending", variant: "default" },
  approved: { label: "Approved", variant: "secondary" },
  rejected: { label: "Rejected", variant: "outline" },
  conflict: { label: "Conflict", variant: "destructive" },
};

export function ProposalStatusBadge({ status }: { status: ProposalSummary["status"] }) {
  return <Badge variant={STATUS[status].variant}>{STATUS[status].label}</Badge>;
}

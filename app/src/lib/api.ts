const API_BASE_URL = import.meta.env.VITE_API_URL ?? "";

import type { TemplateField } from "./template-draft";

export type { FieldType, TemplateField } from "./template-draft";
export type Template = {
  id: string;
  title: string;
  description: string;
  category: string;
  body: string;
  fields: TemplateField[];
  version: number;
  updatedAt: string;
  isExample: boolean;
};
export type TemplateRevision = {
  version: number;
  body: string;
  fields: TemplateField[];
  createdAt: string;
};
export type SavedRunSummary = {
  id: string;
  templateId: string;
  templateVersion: number;
  templateTitle: string;
  createdAt: string;
};
export type SavedRun = SavedRunSummary & {
  body: string;
  fields: TemplateField[];
  values: Record<string, string>;
};
export type SavedRunPage = {
  runs: SavedRunSummary[];
  nextCursor: string | null;
};
export type ProductEventName =
  | "template_opened"
  | "form_started"
  | "prompt_copied"
  | "template_created";

export type ProposalSummary = {
  id: string;
  kind: "update" | "create";
  /** Null for a proposal that creates a new template. */
  templateId: string | null;
  /** Null for a proposal that creates a new template. */
  baseVersion: number | null;
  title: string;
  description: string;
  category: string;
  body: string;
  fields: TemplateField[];
  status: "pending" | "approved" | "rejected" | "conflict";
  createdAt: string;
  decidedAt: string | null;
  appliedVersion: number | null;
  appliedTemplateId: string | null;
};
export type ProposalListStatus = "pending" | "approved" | "rejected" | "conflict" | "all";
export type ProposalDiff = {
  body: Array<{ kind: "same" | "added" | "removed"; text: string }>;
  addedTokens: string[];
  removedTokens: string[];
  fields: Array<{
    key: string;
    kind: "added" | "removed" | "changed";
    breaking: boolean;
    details: string[];
  }>;
  metadata: Array<{ name: "title" | "description" | "category"; from: string; to: string }>;
  breaking: boolean;
};
export type Connection = {
  consentId: string;
  clientName: string;
  scopes: string[];
  connectedAt: string;
};

export class ApiError extends Error {
  readonly status: number;
  readonly details?: Record<string, string | string[] | undefined>;

  constructor(
    message: string,
    status: number,
    details?: Record<string, string | string[] | undefined>,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

/** Writes still on their way to the server. */
const pendingWrites = new Set<Promise<object>>();

/** Reads wait for earlier writes, so a refetch cannot bring back data the user already changed. */
async function request<T extends object>(path: string, init?: RequestInit): Promise<T> {
  if (!init?.method) {
    await Promise.allSettled(pendingWrites);
    return send<T>(path, init);
  }
  const write = send<T>(path, init);
  pendingWrites.add(write);
  try {
    return await write;
  } finally {
    pendingWrites.delete(write);
  }
}

async function send<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    credentials: "include",
    headers: { "content-type": "application/json", ...init?.headers },
  });
  if (!response.ok) {
    let details: unknown;
    try {
      details = await response.json();
    } catch {
      details = undefined;
    }
    // SAFETY: API errors use a JSON object with optional string or string-array details.
    throw new ApiError(
      `Request failed (${response.status})`,
      response.status,
      details as Record<string, string | string[] | undefined> | undefined,
    );
  }
  // SAFETY: each API method supplies the response contract for this request.
  return response.json() as Promise<T>;
}

export const api = {
  trackProductEvent: (name: ProductEventName, templateId: string) =>
    request<{ accepted: true }>("/api/product-events", {
      method: "POST",
      body: JSON.stringify({ name, templateId }),
      keepalive: true,
    }),
  getExample: (id: string) => request<Template>(`/api/examples/${id}`),
  listTemplates: () => request<Template[]>("/api/templates"),
  getTemplate: (id: string) => request<Template>(`/api/templates/${id}`),
  listTemplateRevisions: (id: string) =>
    request<TemplateRevision[]>(`/api/templates/${id}/revisions`),
  createRun: (templateId: string, templateVersion: number, values: Record<string, string>) =>
    request<SavedRun>(`/api/templates/${templateId}/runs`, {
      method: "POST",
      body: JSON.stringify({ templateVersion, values }),
    }),
  listRuns: (cursor?: string) =>
    request<SavedRunPage>(`/api/runs${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`),
  getRun: (id: string) => request<SavedRun>(`/api/runs/${id}`),
  deleteRun: (id: string) => request<{ deleted: true }>(`/api/runs/${id}`, { method: "DELETE" }),
  deleteTemplate: (id: string) =>
    request<{ deleted: true }>(`/api/templates/${id}`, { method: "DELETE" }),
  updateTemplate: (
    id: string,
    input: Pick<Template, "title" | "description" | "body" | "fields">,
    baseVersion?: number,
  ) =>
    request<Template>(`/api/templates/${id}`, {
      method: "PUT",
      body: JSON.stringify({ ...input, baseVersion }),
    }),
  listProposals: (status: ProposalListStatus) =>
    request<{ proposals: ProposalSummary[] }>(`/api/proposals?status=${status}`),
  getProposalDiff: (id: string) =>
    request<{ proposal: ProposalSummary; diff: ProposalDiff }>(`/api/proposals/${id}/diff`),
  decideProposal: (id: string, action: "approve" | "reject") =>
    request<{ status: string; version?: number }>(`/api/proposals/${id}/${action}`, {
      method: "POST",
    }),
  listConnections: () => request<{ connections: Connection[] }>("/api/connections"),
  revokeConnection: (consentId: string) =>
    request<{ revoked: true }>("/api/connections/revoke", {
      method: "POST",
      body: JSON.stringify({ consentId }),
    }),
  continueOAuth: (oauthQuery: string) =>
    request<{ url: string }>("/api/auth/oauth2/continue", {
      method: "POST",
      body: JSON.stringify({ oauth_query: oauthQuery }),
    }),
  respondToConsent: (accept: boolean, oauthQuery: string) =>
    request<{ redirect: true; url: string }>("/api/auth/oauth2/consent", {
      method: "POST",
      body: JSON.stringify({ accept, oauth_query: oauthQuery }),
    }),
  createTemplate: (input: Pick<Template, "title" | "description" | "body" | "fields">) =>
    request<Template>("/api/templates", {
      method: "POST",
      body: JSON.stringify(input),
    }),
};

/**
 * Logs the two OAuth steps that explain a forced sign-in: what an app asked for, and whether each
 * token request worked. Only named fields are logged. Tokens, codes, secrets and bodies never are.
 */

export type OAuthLogEntry = {
  event: "oauth.authorize" | "oauth.token";
  client: string | null;
  status: number;
  app?: string | null;
  scope?: string | null;
  grantType?: string | null;
  error?: string | null;
  errorDescription?: string | null;
};

type Options = {
  handler: (request: Request) => Promise<Response>;
  findAppName: (clientId: string) => Promise<string | null>;
  log?: (entry: OAuthLogEntry) => void;
};

export async function handleWithOAuthLog(
  request: Request,
  { handler, findAppName, log = console.log }: Options,
): Promise<Response> {
  const { pathname } = new URL(request.url);
  const isAuthorize = pathname.endsWith("/oauth2/authorize");

  if (!isAuthorize && !pathname.endsWith("/oauth2/token")) {
    return handler(request);
  }

  // WHY: The handler consumes the body, so read a copy first.
  const body = await request.clone().text();
  const response = await handler(request);

  try {
    log(
      isAuthorize
        ? await authorizeEntry(request.url, response, findAppName)
        : await tokenEntry(
            new URLSearchParams(body),
            request.headers.get("authorization"),
            response,
          ),
    );
  } catch {
    // WHY: Logging must never break sign-in.
  }

  return response;
}

async function authorizeEntry(
  url: string,
  response: Response,
  findAppName: Options["findAppName"],
): Promise<OAuthLogEntry> {
  const query = new URL(url).searchParams;
  const clientId = query.get("client_id");
  const location = response.headers.get("location");

  return {
    event: "oauth.authorize",
    client: shortId(clientId),
    status: response.status,
    app: clientId ? clip(await findAppName(clientId)) : null,
    scope: clip(query.get("scope")),
    // WHY: Failures come back as a redirect. The rest of that URL can hold a code.
    error: location ? clip(new URL(location, url).searchParams.get("error")) : null,
  };
}

async function tokenEntry(
  body: URLSearchParams,
  authorization: string | null,
  response: Response,
): Promise<OAuthLogEntry> {
  // SAFETY: only these two optional strings are read, and both are clipped.
  const failure = (response.ok ? null : await response.clone().json()) as {
    error?: string;
    error_description?: string;
  } | null;

  return {
    event: "oauth.token",
    client: shortId(body.get("client_id") ?? basicClientId(authorization)),
    status: response.status,
    grantType: clip(body.get("grant_type")),
    error: clip(failure?.error),
    errorDescription: clip(failure?.error_description),
  };
}

function basicClientId(authorization: string | null): string | null {
  const encoded = authorization?.match(/^Basic (.+)$/)?.[1];

  return encoded ? (atob(encoded).split(":")[0] ?? null) : null;
}

function shortId(clientId: string | null): string | null {
  return clientId?.slice(0, 6) ?? null;
}

function clip(value: string | null | undefined): string | null {
  return value?.slice(0, 200) ?? null;
}

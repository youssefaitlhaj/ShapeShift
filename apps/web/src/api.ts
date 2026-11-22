/**
 * The HTTP edge.
 *
 * Everything goes through `request`, so credentials handling and error shape are
 * decided in exactly one place.
 */

import { isDemo } from "./demo/mode.js";

/**
 * Where the API lives.
 *
 * Defaults to a same-origin /api, which is what the dev server proxies and what
 * a production deployment should rewrite. It exists as an override because that
 * proxy is a *dev server* feature: `vite build` emits static files with no /api
 * route at all, so a frontend deployed on its own answers /api with its host's
 * 404 page rather than with JSON.
 *
 * Prefer keeping the API same-origin behind a rewrite. Pointing this at another
 * origin means the session cookie has to relax to SameSite=None, giving up the
 * CSRF protection that SameSite=Strict provides.
 */
const API_BASE = import.meta.env["VITE_API_BASE"] ?? "/api";

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/**
 * Reads a response body that is supposed to be JSON.
 *
 * Blindly calling JSON.parse here used to surface parser noise -- "Unexpected
 * token 'T', "The page c"... is not valid JSON" -- which says nothing about what
 * went wrong. HTML coming back from a JSON endpoint has one meaning worth
 * stating plainly: something other than this app's API answered, which in
 * practice is the dev server proxying to the wrong port.
 */
async function readJson(response: Response, path: string): Promise<unknown> {
  const text = await response.text();
  if (text === "") return null;

  const contentType = response.headers.get("content-type") ?? "";
  const looksLikeJson = contentType.includes("json");

  if (!looksLikeJson) {
    const snippet = text.trim().slice(0, 60).replace(/\s+/g, " ");
    throw new ApiError(
      `The server answered ${path} with ${contentType || "an unknown format"} instead of JSON — ` +
        `something other than the ShapeShift API is responding on this address. It replied: "${snippet}…"`,
      response.status,
    );
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(`The server sent a malformed response for ${path}.`, response.status);
  }
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  // The demo has no server. Refusing here, in the one place every call passes
  // through, is what guarantees no screen can reach it -- whatever it forgets.
  if (isDemo()) throw new ApiError("Not in the demo.", 0);

  // Built up rather than spread inline: under exactOptionalPropertyTypes an
  // explicit `headers: undefined` is not the same as omitting the key.
  const headers: Record<string, string> = {};
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  Object.assign(headers, init.headers ?? {});

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      // Without this the session cookie is neither sent nor stored, and every
      // request looks anonymous.
      credentials: "same-origin",
      headers,
    });
  } catch {
    // fetch only rejects when the request never completed -- the server is
    // unreachable, not merely unhappy. Worth saying so distinctly.
    throw new ApiError("Couldn't reach the server. Is the API running?", 0);
  }

  if (response.status === 204) return undefined as T;

  const body = await readJson(response, path);

  if (!response.ok) {
    const message =
      typeof body === "object" && body !== null && "error" in body
        ? String((body as { error: unknown }).error)
        : `Request failed (${response.status}).`;
    throw new ApiError(message, response.status);
  }

  return body as T;
}

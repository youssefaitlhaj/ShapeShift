/**
 * The HTTP edge.
 *
 * Everything goes through `request`, so credentials handling and error shape are
 * decided in exactly one place.
 */

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  // Built up rather than spread inline: under exactOptionalPropertyTypes an
  // explicit `headers: undefined` is not the same as omitting the key.
  const headers: Record<string, string> = {};
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  Object.assign(headers, init.headers ?? {});

  const response = await fetch(`/api${path}`, {
    ...init,
    // Without this the session cookie is neither sent nor stored, and every
    // request looks anonymous.
    credentials: "same-origin",
    headers,
  });

  if (response.status === 204) return undefined as T;

  const text = await response.text();
  const body: unknown = text === "" ? null : JSON.parse(text);

  if (!response.ok) {
    const message =
      typeof body === "object" && body !== null && "error" in body
        ? String((body as { error: unknown }).error)
        : "Something went wrong.";
    throw new ApiError(message, response.status);
  }

  return body as T;
}

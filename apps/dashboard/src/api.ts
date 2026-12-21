const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? "";

export function getStoredToken(): string | null {
  return localStorage.getItem("continuum_token");
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem("continuum_token", token);
  } else {
    localStorage.removeItem("continuum_token");
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  if (!headers.has("content-type") && options.body) {
    headers.set("content-type", "application/json");
  }
  if (token && !headers.has("authorization")) {
    headers.set("authorization", `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers
    });
  } catch {
    throw new Error(
      "Cannot reach the Continuum API (http://localhost:3000). Make sure PostgreSQL and the API server (`npm run dev` in apps/api) are running."
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = (data as { message?: string }).message ?? `Request failed (${response.status})`;
    throw new Error(message);
  }
  return data as T;
}

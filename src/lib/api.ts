// In-memory Bearer session token (never persisted in localStorage/sessionStorage for XSS safety)
let authToken: string | null = null;

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const msg = (data as { error?: string }).error || `Request failed (${response.status})`;
    throw new ApiError(msg, response.status);
  }
  return data as T;
}

export async function uploadImageFile(file: File): Promise<string> {
  const form = new FormData();
  form.append('image', file);
  const res = await apiRequest<{ url: string }>('/api/uploads', {
    method: 'POST',
    body: form,
  });
  return res.url;
}

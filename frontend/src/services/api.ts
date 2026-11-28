import type {
  AnalyzeRoutesRequest,
  AnalyzeRoutesResponse,
  GeocodeSuggestion,
  HealthResponse,
} from '../types/routing';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') || 'http://localhost:8000';

async function parseError(response: Response): Promise<string> {
  try {
    const data = await response.json();
    if (typeof data?.detail === 'string') return data.detail;
    return JSON.stringify(data);
  } catch {
    return `Request failed with status ${response.status}`;
  }
}

export async function checkHealth(): Promise<HealthResponse> {
  const response = await fetch(`${API_BASE_URL}/api/health/`);
  if (!response.ok) {
    throw new Error(await parseError(response));
  }
  return response.json();
}

export async function searchPlaces(query: string): Promise<GeocodeSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];
  const response = await fetch(
    `${API_BASE_URL}/api/geocode/?q=${encodeURIComponent(trimmed)}`
  );
  if (!response.ok) {
    throw new Error(await parseError(response));
  }
  const data = await response.json();
  return data.results ?? [];
}

export async function analyzeRoutes(
  payload: AnalyzeRoutesRequest
): Promise<AnalyzeRoutesResponse> {
  const response = await fetch(`${API_BASE_URL}/api/routes/analyze/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(await parseError(response));
  }
  return response.json();
}

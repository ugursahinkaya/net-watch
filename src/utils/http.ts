import fetch, { RequestInit } from "node-fetch";

export async function fetchJsonWithRetry<T = any>(
  url: string,
  {
    retries = 2,
    baseDelayMs = 300,
    timeoutMs = 5000,
    headers = {},
  }: { retries?: number; baseDelayMs?: number; timeoutMs?: number; headers?: Record<string, string> } = {}
): Promise<T | undefined> {
  let lastError: any;
  for (let i = 0; i <= retries; i++) {
    try {
      const controller = new AbortController();
      const id = setTimeout(() => controller.abort(), timeoutMs);
      const resp = await fetch(url, { headers, signal: controller.signal } as RequestInit);
      clearTimeout(id);
      if (resp.ok) {
        return (await resp.json()) as T;
      }
    } catch (e) {
      lastError = e;
    }
    if (i < retries) {
      await new Promise(res => setTimeout(res, baseDelayMs * Math.pow(2, i)));
    }
  }
  return undefined;
}
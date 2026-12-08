import { deadlineSignal } from '@/lib/deadlineSignal';

/* A GET that asks again by itself before it gives up (OWNER-RULES 30, 142o): twice more, after 1.5 s and 4 s, for a network failure, a timeout or a 5xx. A 4xx (a
 * refusal, a rate limit) is an answer and returns at once. Every attempt gets its own time limit. Only for reads that cost nothing to repeat; never for a paid or
 * state-changing call. The caller still handles the final failure exactly as before. */
const WAITS_MS = [1_500, 4_000];

export async function fetchQuiet(url: string, init: Omit<RequestInit, 'signal'> = {}, timeoutMs = 20_000): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const last = attempt >= WAITS_MS.length;
    try {
      const res = await fetch(url, { ...init, signal: deadlineSignal(timeoutMs) });
      if (res.status < 500 || last) return res;
    } catch (e) {
      if (last) throw e;
    }
    await new Promise((resolve) => setTimeout(resolve, WAITS_MS[attempt]));
  }
}

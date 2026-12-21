/* WHETHER THIS BROWSER LAST SAW A PRO PLAN (QA phone sweep, #1185: a Free account's Dashboard and Research asked Pro-only routes on load and got a 403 and a console error each).
   The Pro cards (Macro context, Dry powder) start their read before the plan is known, because waiting for it cost a Pro visit 2 to 5 seconds (#1171, #1651). That early start is only worth it for someone who is probably Pro, so it is made only when this browser last saw a Pro plan. Anyone else waits for the plan and a Free account sends nothing. A Pro account on a browser that has never seen it waits once, and then every later visit is early again. A hint only: the server still decides, and a wrong guess costs one 403. */
const KEY = 'lhq:plan-was-pro';

export function planWasPro(): boolean {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}

export function rememberPlan(entitled: boolean): void {
  try { localStorage.setItem(KEY, entitled ? '1' : '0'); } catch { /* storage blocked: the card just waits for the plan */ }
}

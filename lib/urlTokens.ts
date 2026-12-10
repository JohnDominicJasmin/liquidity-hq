/* THE SESSION IN THE ADDRESS DOES NOT STAY IN THE ADDRESS (account hunt S2, PM 2026-12-10). The reset link and the Google return carry the session in the URL fragment. Once the page has
 * taken it in, the fragment is wiped with history.replaceState, so it is not left in the browser's history, the address bar or a copied link. Called after the session is established:
 * wiping earlier would take the tokens away from the client before it read them. */
export function wipeAuthFragment(): void {
  if (typeof window === 'undefined') return;
  try {
    if (!/(?:^|[#&])(?:access_token|refresh_token|provider_token|provider_refresh_token|type=recovery|type=signup|type=magiclink|error_description)=?/.test(window.location.hash)) return;
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  } catch { /* history unavailable: nothing to wipe with */ }
}

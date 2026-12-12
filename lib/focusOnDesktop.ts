/* A ref callback for the first field of a short form: focus it on arrival at desktop width only (#2875 P4). On a phone the keyboard opens at once and covers the page, and the field shows the focus ring before anyone has touched it. */
export function focusOnDesktop(el: HTMLElement | null): void {
  if (el && typeof window !== 'undefined' && window.matchMedia('(min-width: 641px)').matches) el.focus();
}

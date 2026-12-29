/* The Ask AI button's icon (a chat bubble with a chart line), one copy for the chat itself and for the stand-in button its loader draws when the chat's
   file failed to load (components/GrokChatLoader.tsx), so both look the same. */
export default function GrokFabIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 4.5H20V16.5H11L6.5 20.5V16.5H4Z" />
      <path d="M7.5 13L10.5 9.5L13.5 12L17 8" />
    </svg>
  );
}

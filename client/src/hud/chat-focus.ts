export const CHAT_INPUT_ID = 'chat-input';

/** Enter jumps from the handlebar to the keyboard. */
export function focusChat(): void {
  document.getElementById(CHAT_INPUT_ID)?.focus();
}

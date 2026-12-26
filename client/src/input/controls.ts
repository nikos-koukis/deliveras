/**
 * Held driving keys. `event.code` names the physical key, so WASD also works
 * while the Greek keyboard layout is active.
 */
export const DRIVE_KEYS: Readonly<Record<string, keyof DriveInput>> = {
  KeyW: 'forward',
  ArrowUp: 'forward',
  KeyS: 'back',
  ArrowDown: 'back',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  Space: 'brake',
};

export interface DriveInput {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  brake: boolean;
}

/** Read by the physics step; written by the keyboard listeners and the touch buttons below. */
export const driveInput: DriveInput = { forward: false, back: false, left: false, right: false, brake: false };

/** Pointer id of a finger on the glass → the control it holds. */
const fingers = new Map<number, keyof DriveInput>();

/** The touch counterpart of a held key. A finger holds one control at a time; `null` lets go. */
export function holdWith(finger: number, control: keyof DriveInput | null): void {
  const before = fingers.get(finger);
  if (control) fingers.set(finger, control);
  else fingers.delete(finger);
  if (before && !Array.from(fingers.values()).includes(before)) driveInput[before] = false;
  if (control) driveInput[control] = true;
}

export function releaseAll(): void {
  fingers.clear();
  for (const key of Object.values(DRIVE_KEYS)) driveInput[key] = false;
}

export interface ActionHandlers {
  onInteract: () => void;
  onHonk: () => void;
  onMute: () => void;
  onShoutout: (index: number) => void;
  onOpenChat: () => void;
}

const isTyping = (event: KeyboardEvent): boolean =>
  event.target instanceof HTMLElement && event.target.matches('input, textarea');

/** Starts listening to the keyboard and returns the function that stops it. */
export function listenToKeyboard(handlers: ActionHandlers): () => void {
  const onKeyDown = (event: KeyboardEvent): void => {
    if (isTyping(event) || event.ctrlKey || event.metaKey || event.altKey) return;
    const drive = DRIVE_KEYS[event.code];
    if (drive) {
      driveInput[drive] = true;
      // Arrows and Space would otherwise scroll or press the focused button.
      event.preventDefault();
      return;
    }
    if (event.repeat) return;
    const shoutout = /^(?:Digit|Numpad)([1-3])$/.exec(event.code);
    if (shoutout) handlers.onShoutout(Number(shoutout[1]) - 1);
    else if (event.code === 'KeyE') handlers.onInteract();
    else if (event.code === 'KeyH') handlers.onHonk();
    else if (event.code === 'KeyM') handlers.onMute();
    else if (event.code === 'Enter') {
      event.preventDefault();
      handlers.onOpenChat();
    }
  };
  // Not filtered by isTyping: a key held while the chat opens must still be released.
  const onKeyUp = (event: KeyboardEvent): void => {
    const drive = DRIVE_KEYS[event.code];
    if (drive) driveInput[drive] = false;
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', releaseAll);
  return () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', releaseAll);
    releaseAll();
  };
}

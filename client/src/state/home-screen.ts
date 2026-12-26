/** How the page was opened, as far as it matters for hiding the browser's bars. */
export interface Opened {
  userAgent: string;
  /** From an icon on the Home Screen, so without bars already. */
  isFromIcon: boolean;
}

function howOpened(): Opened {
  const isFromIcon =
    matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches ||
    // Only Safari has this one.
    ('standalone' in navigator && navigator.standalone === true);
  return { userAgent: navigator.userAgent, isFromIcon };
}

/** On an iPhone no page may hide the bars by itself. An icon on the Home Screen is the only way. */
export const needsHomeScreen = ({ userAgent, isFromIcon }: Opened = howOpened()): boolean =>
  /\b(iPhone|iPod)\b/.test(userAgent) && !isFromIcon;

import type { TouchEvent } from 'react';

/** Phones and tablets. A laptop with a touch screen still counts as a computer. */
export const hasTouch = matchMedia('(pointer: coarse)').matches;

interface TapHandlers {
  onClick: () => void;
  onTouchEnd: (event: TouchEvent) => void;
}

/**
 * For buttons that are tapped during the ride. While one thumb holds the gas, browsers report no clicks
 * from the other hand, only touches.
 *
 * @example
 * <button type="button" {...onTap(interact)}>
 */
export const onTap = (action: () => void): TapHandlers => ({
  onClick: action,
  onTouchEnd: (event) => {
    // Without this, a tap with one finger would count twice: as a touch and as a click.
    event.preventDefault();
    action();
  },
});

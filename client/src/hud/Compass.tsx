import { useEffect, useRef, type JSX } from 'react';
import { bearingOffset, headingToBearing } from '../game/math.ts';
import { el } from '../i18n/el.ts';
import { live } from '../state/live.ts';

interface Mark {
  bearing: number;
  label?: { short: string; name: string };
}

/** Only the sea and the castle have names; the ticks between them leave the names room. No map, no targets. */
const MARKS: readonly Mark[] = [
  { bearing: 0, label: { short: el.seaShort, name: el.sea } },
  { bearing: 180, label: { short: el.castleShort, name: el.castle } },
  ...[60, 75, 90, 105, 120, 240, 255, 270, 285, 300].map((bearing) => ({ bearing })),
];

/** Degrees visible to each side of the needle. */
const HALF_VIEW = 105;
/** Share of the plate that marks use, so a label at the edge is faded but never cut. */
const SPREAD = 0.76;

export function Compass(): JSX.Element {
  const strip = useRef<HTMLDivElement>(null);

  // Written straight to the DOM: re-rendering React 60 times a second would be waste.
  useEffect(() => {
    let frame = 0;
    const update = (): void => {
      const bearing = headingToBearing(live.me.rotY);
      const halfWidth = (strip.current?.clientWidth ?? 0) / 2;
      for (const [index, child] of Array.from(strip.current?.children ?? []).entries()) {
        const offset = bearingOffset(bearing, MARKS[index]!.bearing);
        const share = offset / HALF_VIEW;
        const { style } = child as HTMLElement;
        style.transform = `translateX(${(share * halfWidth * SPREAD).toFixed(1)}px)`;
        style.opacity = String(Math.max(0, 1 - Math.abs(share) ** 3));
      }
      frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div
      role="img"
      aria-label={el.compassLabel}
      className="enamel-plate absolute top-4 left-1/2 h-14 w-[min(23rem,48vw)] -translate-x-1/2 overflow-hidden pointer-coarse:top-2 pointer-coarse:h-11 pointer-coarse:w-[min(16rem,calc(100cqw-14rem))] pointer-coarse:landscape:w-[min(12rem,calc(100cqw-33rem))]"
    >
      <div ref={strip} className="absolute inset-x-3 inset-y-0">
        {MARKS.map(({ bearing, label }) => (
          <div key={bearing} className="absolute inset-0 flex items-center justify-center font-display font-extrabold">
            {label ? (
              <span className="flex items-baseline gap-1.5 whitespace-nowrap">
                <span className="text-3xl leading-none pointer-coarse:text-2xl pointer-coarse:leading-none pointer-coarse:portrait:hidden">
                  {label.short}
                </span>
                <span className="text-xl leading-none tracking-wide pointer-coarse:text-base pointer-coarse:leading-none">
                  {label.name}
                </span>
              </span>
            ) : (
              <span className="h-3 w-0.5 bg-white/60" />
            )}
          </div>
        ))}
      </div>
      <span className="absolute top-0 left-1/2 -translate-x-1/2 border-x-7 border-t-9 border-x-transparent border-t-orange" />
    </div>
  );
}

import type { JSX } from 'react';
import { el } from '../i18n/el.ts';
import { currentStage, percentOf, useLoading } from '../state/loading.ts';
import { StreetSignTitle } from './StreetSignTitle.tsx';

const LANE_MARKS = 'repeating-linear-gradient(90deg, white 0 28px, transparent 28px 52px)';

/** Side view, riding to the right. */
function ScooterIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 76 56" aria-hidden className="h-11 w-auto">
      <g fill="none" stroke="#17202f" strokeWidth="4.5">
        <circle cx="17" cy="45" r="8" />
        <circle cx="61" cy="45" r="8" />
      </g>
      <path d="M61 45 53 21h-6" fill="none" stroke="#c8ccd2" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M12 36c0-6 5-9 11-9h13l5 8h7l5-13 5 2-5 19H29c0-7-10-9-17-7z" fill="#c42f24" />
      <path d="M20 26h18l-1 4H21z" fill="#17202f" />
      <rect x="3" y="7" width="20" height="18" rx="2" fill="#f26a1b" />
      <path d="M3 12h20" stroke="#c9500c" strokeWidth="2" />
      <path d="M36 27c-6 0-8-3-7-7l2-7h7l3 6 9 2-1 4-11-1 1 4 4 10-4 1z" fill="#3a4658" />
      <circle cx="36" cy="7" r="6.5" fill="#f8f6ef" />
      <path d="M36 4.5h6.4V9H37z" fill="#17202f" />
    </svg>
  );
}

/** A road that gets its lane marks as the city arrives. */
function RoadBar({ percent }: { percent: number }): JSX.Element {
  // Two shifts that cancel out keep the marks in place. Unlike a width, they go on while the city is being built.
  const shift = 100 - percent;
  return (
    <div
      role="progressbar"
      aria-label={el.loadingCity}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className="relative h-16 overflow-hidden rounded-md bg-ink-soft shadow-lg"
    >
      <div className="absolute inset-x-0 bottom-2.5 h-1 opacity-20" style={{ background: LANE_MARKS }} />
      <div className="absolute inset-y-0 right-14 left-0">
        <div
          className="absolute inset-0 transition-transform duration-500 ease-out"
          style={{ transform: `translateX(-${shift}%)` }}
        >
          <div className="absolute inset-0 overflow-hidden">
            <div
              className="absolute inset-x-0 bottom-2.5 h-1 transition-transform duration-500 ease-out"
              style={{ background: LANE_MARKS, transform: `translateX(${shift}%)` }}
            />
          </div>
          <div className="absolute bottom-2.5 left-full">
            <ScooterIcon />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Covers everything until the city can be ridden, and says so when that will not happen. */
export function LoadingScreen({ hasWebgl }: { hasWebgl: boolean }): JSX.Element {
  const { done, isReady, hasFailed } = useLoading();
  const percent = percentOf(done);
  const problem = hasWebgl ? (hasFailed ? el.sceneError : null) : el.noWebgl;
  return (
    <div
      className={`absolute inset-0 grid place-items-center overflow-y-auto bg-sky p-safe-5 transition-[opacity,visibility] duration-700 ${isReady ? 'pointer-events-none invisible opacity-0' : ''}`}
    >
      <div className="flex w-full max-w-[26rem] flex-col gap-6">
        <StreetSignTitle />
        {problem ? (
          <div role="alert" className="flex flex-col items-start gap-4 rounded-md bg-paper p-5 shadow-xl">
            <p className="font-medium">{problem}</p>
            {hasWebgl && (
              <button
                type="button"
                onClick={() => location.reload()}
                className="cursor-pointer rounded bg-orange px-5 pt-2 pb-1.5 font-display text-2xl font-extrabold tracking-wide text-ink transition hover:brightness-110"
              >
                {el.tryAgain}
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <RoadBar percent={percent} />
            <p className="flex items-baseline justify-between gap-4 font-medium">
              {percent === 100 ? el.loadingDone : el.loadingStages[currentStage(done)]}
              <span className="font-display text-5xl leading-none font-extrabold tabular-nums">{percent}%</span>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

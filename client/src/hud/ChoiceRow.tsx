import type { JSX } from 'react';

/** A few options side by side, one of them chosen. */
export function ChoiceRow<T extends string>({
  name,
  legend,
  hint,
  options,
  labels,
  chosen,
  onChoose,
}: {
  name: string;
  legend: string;
  hint: string;
  options: Record<string, T>;
  labels: Record<T, string>;
  chosen: T;
  onChoose: (option: T) => void;
}): JSX.Element {
  return (
    <fieldset className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <legend className="mb-2 text-sm font-semibold">{legend}</legend>
      <div className="flex rounded border-2 border-ink/20 bg-white p-0.5">
        {Object.values(options).map((option) => (
          <label key={option} className="cursor-pointer">
            <input
              type="radio"
              name={name}
              value={option}
              checked={chosen === option}
              onChange={() => onChoose(option)}
              className="peer sr-only"
            />
            <span className="block rounded-sm px-3.5 py-1 text-sm font-semibold text-ink-soft peer-checked:bg-enamel pointer-coarse:grid pointer-coarse:h-11 pointer-coarse:place-items-center pointer-coarse:px-5 peer-checked:text-white peer-focus-visible:ring-3 peer-focus-visible:ring-orange">
              {labels[option]}
            </span>
          </label>
        ))}
      </div>
      <span className="text-sm text-ink-soft">{hint}</span>
    </fieldset>
  );
}

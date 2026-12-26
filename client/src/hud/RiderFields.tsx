import { NICKNAME_MAX_LENGTH, SCOOTER_COLORS, type ScooterColor } from '@deliveras/shared';
import type { JSX, Ref } from 'react';
import { el } from '../i18n/el.ts';

const COLORS = Object.entries(SCOOTER_COLORS) as Array<[ScooterColor, string]>;

export function NameField({
  ref,
  value,
  hasError,
  onChange,
}: {
  ref: Ref<HTMLInputElement>;
  value: string;
  hasError: boolean;
  onChange: (value: string) => void;
}): JSX.Element {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-semibold pointer-coarse:gap-1">
      {el.nickname}
      <input
        ref={ref}
        type="text"
        value={value}
        maxLength={NICKNAME_MAX_LENGTH}
        placeholder={el.nicknamePlaceholder}
        autoComplete="nickname"
        // A phone would otherwise "correct" names, and offer a return key that says nothing.
        autoCapitalize="words"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        aria-invalid={hasError}
        aria-describedby={hasError ? 'nickname-error' : undefined}
        onChange={(event) => onChange(event.target.value)}
        className="rounded border-2 border-ink/20 bg-white px-3 py-2.5 text-lg font-medium placeholder:text-ink-soft/70 focus:border-enamel focus:outline-none aria-invalid:border-bad pointer-coarse:py-1.5"
      />
      {hasError && (
        <span id="nickname-error" role="alert" className="font-medium text-bad">
          {el.nicknameError}
        </span>
      )}
    </label>
  );
}

export function ColorField({
  value,
  onChange,
}: {
  value: ScooterColor;
  onChange: (color: ScooterColor) => void;
}): JSX.Element {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-semibold pointer-coarse:mb-0.5">{el.scooterColor}</legend>
      <div className="flex flex-wrap gap-2.5 pointer-coarse:flex-nowrap pointer-coarse:justify-between pointer-coarse:gap-0">
        {COLORS.map(([id, hex]) => (
          <label key={id} title={el.colors[id]} className="cursor-pointer pointer-coarse:p-1">
            <input
              type="radio"
              name="color"
              value={id}
              checked={value === id}
              onChange={() => onChange(id)}
              className="peer sr-only"
            />
            <span
              aria-hidden
              style={{ backgroundColor: hex }}
              className="block size-10 rounded-full border-2 border-ink/20 ring-offset-3 ring-offset-paper transition peer-checked:ring-3 peer-checked:ring-enamel peer-focus-visible:ring-3 peer-focus-visible:ring-orange pointer-coarse:size-9 pointer-coarse:ring-offset-2"
            />
            <span className="sr-only">{el.colors[id]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

import type { JSX } from 'react';
import { el } from '../i18n/el.ts';
import { Quality, setQuality, useSettings } from '../state/settings.ts';
import { ChoiceRow } from './ChoiceRow.tsx';

/** High or low graphics. Works while riding too. */
export function GraphicsToggle(): JSX.Element {
  const quality = useSettings((state) => state.quality);
  return (
    <ChoiceRow
      name="quality"
      legend={el.quality}
      hint={el.qualityHint}
      options={Quality}
      labels={el.qualityLevels}
      chosen={quality}
      onChoose={setQuality}
    />
  );
}

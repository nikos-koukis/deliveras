import type { JSX } from 'react';
import { el } from '../i18n/el.ts';
import { Daytime } from '../state/daytime.ts';
import { setDaytime, useSettings } from '../state/settings.ts';
import { ChoiceRow } from './ChoiceRow.tsx';

/** Day, night, or the sky of the city clock. Only this rider sees the difference. */
export function DaytimeToggle(): JSX.Element {
  const daytime = useSettings((state) => state.daytime);
  return (
    <ChoiceRow
      name="daytime"
      legend={el.daytime}
      hint={el.daytimeHint}
      options={Daytime}
      labels={el.daytimes}
      chosen={daytime}
      onChoose={setDaytime}
    />
  );
}

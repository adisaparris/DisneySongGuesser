import { useEffect, useId, useRef } from 'react';
import { LADDER, SMALL_POOL } from '../config';
import { CATEGORIES, CATEGORY_LABELS, ERAS, ERA_LABELS } from '../data/schema';
import { formatSeconds } from '../game/ladder';
import type { PoolCounts } from '../game/pool';
import {
  DIFFICULTIES,
  DIFFICULTY_RULES,
  START_CHAPTERS,
  wantsReducedMotion,
  type CategoryFilter,
  type EraFilter,
  type Settings,
} from '../game/settings';
import './SettingsDrawer.css';

type Props = {
  open: boolean;
  onClose: () => void;
  settings: Settings;
  /** Pool sizes for the current settings and for each option swapped in. */
  counts: PoolCounts;
  onChange: (change: Partial<Settings>) => void;
  /** A round has started, so pool and starting-clip changes wait for the next song. */
  roundInProgress: boolean;
  onReroll: () => void;
  /** Rerolling now would end this streak (0: it wouldn't). */
  rerollEndsStreak: number;
};

type Option<T> = {
  value: T;
  label: string;
  description?: string;
  disabled?: boolean;
  /** Songs in the pool with this option chosen. */
  count?: number;
};

const songs = (n: number) => `${n} ${n === 1 ? 'song' : 'songs'}`;

/** What the pool holds, and a warning when it's small enough to repeat soon. */
function poolStatus(n: number): { text: string; small: boolean } {
  if (n === 0)
    return { text: 'No songs match these settings, so every song is in play.', small: true };
  if (n < SMALL_POOL)
    return {
      text: `Only ${songs(n)} ${n === 1 ? 'matches' : 'match'} these settings, so you’ll hear repeats soon.`,
      small: true,
    };
  return { text: `${songs(n)} in your pool.`, small: false };
}

/** Options that would leave no songs are disabled, unless already chosen. */
function withCounts<T extends string>(
  options: { value: T; label: string; description?: string }[],
  counts: Record<T, number>,
  current: T,
): Option<T>[] {
  return options.map((o) => ({
    ...o,
    count: counts[o.value],
    disabled: counts[o.value] === 0 && o.value !== current,
  }));
}

function RadioGroup<T extends string | number>({
  legend,
  name,
  options,
  value,
  onChange,
}: {
  legend: string;
  name: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="settings__group">
      <legend className="settings__legend">{legend}</legend>
      {options.map((o) => (
        <label key={String(o.value)} className="settings__option">
          <input
            type="radio"
            name={name}
            checked={o.value === value}
            disabled={o.disabled}
            onChange={() => onChange(o.value)}
          />
          <span className="settings__option-text">
            <span className="settings__option-label">
              <span>{o.label}</span>
              {o.count !== undefined && (
                <>
                  <span className="settings__count" aria-hidden="true">
                    {o.count}
                  </span>
                  <span className="visually-hidden">, {songs(o.count)}</span>
                </>
              )}
            </span>
            {o.description && <span className="settings__description">{o.description}</span>}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** The settings drawer: a modal dialog that slides in from the side. */
export default function SettingsDrawer({
  open,
  onClose,
  settings,
  counts,
  onChange,
  roundInProgress,
  onReroll,
  rerollEndsStreak,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const systemReduced =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lastChapter = DIFFICULTY_RULES[settings.difficulty].lastChapter;
  const pool = poolStatus(counts.current);

  return (
    <dialog
      ref={dialogRef}
      className="settings"
      aria-labelledby={`${id}-title`}
      onClose={onClose}
      // A click on the backdrop lands on the dialog element itself.
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="settings__panel">
        <header className="settings__header">
          <h2 id={`${id}-title`} className="settings__title gilt page-heading">
            Settings
          </h2>
          <button type="button" className="button" onClick={onClose}>
            Done
          </button>
        </header>

        {roundInProgress && (
          <p className="settings__note">
            This song carries on as it is. Changes to the songs and the starting clip apply from the
            next one.
          </p>
        )}

        <RadioGroup
          legend="Difficulty"
          name={`${id}-difficulty`}
          value={settings.difficulty}
          onChange={(difficulty) => onChange({ difficulty })}
          options={withCounts(
            DIFFICULTIES.map((d) => ({
              value: d,
              label: DIFFICULTY_RULES[d].label,
              description: DIFFICULTY_RULES[d].description,
            })),
            counts.difficulty,
            settings.difficulty,
          )}
        />

        <RadioGroup<CategoryFilter>
          legend="Songs from"
          name={`${id}-category`}
          value={settings.category}
          onChange={(category) => onChange({ category })}
          options={withCounts<CategoryFilter>(
            [
              { value: 'all', label: 'Everything' },
              ...CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] })),
            ],
            counts.category,
            settings.category,
          )}
        />

        <RadioGroup<EraFilter>
          legend="Era"
          name={`${id}-era`}
          value={settings.era}
          onChange={(era) => onChange({ era })}
          options={withCounts<EraFilter>(
            [
              { value: 'any', label: 'Any era' },
              ...ERAS.map((e) => ({ value: e, label: ERA_LABELS[e] })),
            ],
            counts.era,
            settings.era,
          )}
        />

        <p role="status" className={pool.small ? 'settings__note' : 'settings__pool'}>
          {pool.text}
        </p>

        <RadioGroup<number>
          legend="Starting clip"
          name={`${id}-start`}
          value={settings.startChapter}
          onChange={(startChapter) => onChange({ startChapter })}
          options={START_CHAPTERS.map((c) => ({
            value: c,
            label: formatSeconds(LADDER[c]),
            description:
              c > lastChapter
                ? `Impossible stops at ${formatSeconds(LADDER[lastChapter])}`
                : undefined,
            disabled: c > lastChapter,
          }))}
        />

        <div className="settings__group">
          <label className="settings__legend" htmlFor={`${id}-volume`}>
            Volume
          </label>
          <div className="settings__volume">
            <input
              id={`${id}-volume`}
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(settings.volume * 100)}
              onChange={(e) => onChange({ volume: Number(e.target.value) / 100 })}
            />
            <output htmlFor={`${id}-volume`}>{Math.round(settings.volume * 100)}%</output>
          </div>
        </div>

        <div className="settings__group">
          <label className="settings__option">
            <input
              type="checkbox"
              checked={wantsReducedMotion(settings, systemReduced)}
              onChange={(e) => onChange({ reduceMotion: e.target.checked })}
            />
            <span className="settings__option-text">
              <span>Reduce motion</span>
              <span className="settings__description">
                Follows your device’s setting until you change it here.
              </span>
            </span>
          </label>
        </div>

        <div className="settings__group">
          <button
            type="button"
            className="button"
            onClick={onReroll}
            aria-describedby={`${id}-reroll`}
          >
            Reroll this song
          </button>
          <p id={`${id}-reroll`} className="settings__description">
            {rerollEndsStreak > 0
              ? `You’ve already heard this one, so rerolling counts as a miss and ends your streak of ${rerollEndsStreak}.`
              : 'Deals a different song from your pool.'}
          </p>
        </div>
      </div>
    </dialog>
  );
}

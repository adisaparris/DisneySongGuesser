/**
 * Daily Song: the same song for everyone, changing at midnight Central. One
 * go a day: the round is saved as it goes, so a reload brings back the same
 * round or its result, never a fresh try. The rules live in src/game/daily.ts.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import ChallengeVerdict from '../components/ChallengeVerdict';
import Countdown from '../components/Countdown';
import DailyStats from '../components/DailyStats';
import PageTurn from '../components/PageTurn';
import ResultCard from '../components/ResultCard';
import RoundStage from '../components/RoundStage';
import ShareButton from '../components/ShareButton';
import { useShortcuts } from '../components/shortcuts';
import { usePreview } from '../components/usePreview';
import { useRoundControls } from '../components/useRoundControls';
import { DAILY_TZ } from '../config';
import type { DailySchedule, Song } from '../data/schema';
import { useDailySchedule, useSongs } from '../data/useSongs';
import { challengeIntro, challengeTitle, type Challenge } from '../game/challenge';
import {
  applyDailyEvent,
  currentStreak,
  isDailyGame,
  isDailyStats,
  puzzleFor,
  startDaily,
  type DailyPuzzle,
  type DailyState,
} from '../game/daily';
import {
  addDays,
  dateKeyIn,
  longDate,
  nextMidnight,
  startOfDay,
  type DateKey,
} from '../game/dates';
import { isFresh, isOver, type RoundEvent } from '../game/round';
import { roundMarks, shareText } from '../game/share';
import { createSuggester, type Suggestion } from '../game/suggest';
import { store } from '../storage';
import './Daily.css';

function loadSaved() {
  return {
    game: store.read('daily:game', isDailyGame),
    stats: store.read('daily:stats', isDailyStats),
  };
}

function save(state: DailyState): void {
  store.write('daily:game', state.game);
  store.write('daily:stats', state.stats);
}

/** Today's date in Central time, updated at midnight and whenever the tab comes back. */
function useToday(): [DateKey, () => void] {
  const [today, setToday] = useState(() => dateKeyIn(DAILY_TZ));
  const refresh = useCallback(() => setToday(dateKeyIn(DAILY_TZ)), []);
  useEffect(() => {
    const timer = setTimeout(refresh, nextMidnight(DAILY_TZ).getTime() - Date.now() + 250);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [today, refresh]);
  return [today, refresh];
}

/**
 * The Daily Song page. A challenge link for today's song opens it too, with
 * the challenge: it plays as the friend's own Daily, then compares results.
 */
export default function Daily({ challenge }: { challenge?: Challenge }) {
  const songs = useSongs();
  const schedule = useDailySchedule();
  const error = songs.error ?? schedule.error;
  if (error) {
    return (
      <div className="notice" role="alert">
        <p>Couldn’t open today’s page. Check your connection, then try again.</p>
        <button
          type="button"
          className="button"
          onClick={() => {
            if (songs.error) songs.retry();
            if (schedule.error) schedule.retry();
          }}
        >
          Try again
        </button>
      </div>
    );
  }
  if (!songs.songs || !schedule.data) return <p className="notice">Opening today’s page…</p>;
  return <DailyDay songs={songs.songs} schedule={schedule.data} challenge={challenge} />;
}

type DayProps = { songs: Song[]; schedule: DailySchedule; challenge?: Challenge };

function DailyDay({ songs, schedule, challenge }: DayProps) {
  const byId = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);
  const suggest = useMemo(() => createSuggester(songs), [songs]);
  const [today, refreshToday] = useToday();
  // The puzzle on screen. It only moves to a new day between rounds, so a
  // round still going at midnight can be finished.
  const [shown, setShown] = useState(today);
  const isKnown = (id: string) => byId.has(id);
  const shownLookup = puzzleFor(shown, schedule, isKnown);
  const lookup = shownLookup.kind === 'ready' ? shownLookup : puzzleFor(today, schedule, isKnown);
  const goToToday = useCallback(() => setShown(today), [today]);

  if (lookup.kind === 'before-launch') {
    return (
      <div className="notice">
        <p>The first Daily Song is on {longDate(lookup.launch)}.</p>
        <p>
          Until then, try <Link to="/">Unlimited</Link>.
        </p>
      </div>
    );
  }
  if (lookup.kind === 'missing') {
    return (
      <div className="notice">
        <p>Today’s song isn’t ready yet. Check back soon.</p>
        <p>
          Meanwhile, try <Link to="/">Unlimited</Link>.
        </p>
      </div>
    );
  }
  return (
    <PageTurn turnKey={lookup.puzzle.date}>
      <DailyGame
        key={lookup.puzzle.date}
        puzzle={lookup.puzzle}
        songs={songs}
        byId={byId}
        suggest={suggest}
        newDay={today !== lookup.puzzle.date}
        onNewDay={goToToday}
        onCountdownDone={refreshToday}
        challenge={challenge?.date === lookup.puzzle.date ? challenge : undefined}
      />
    </PageTurn>
  );
}

type GameProps = {
  puzzle: DailyPuzzle;
  songs: Song[];
  byId: Map<string, Song>;
  suggest: (query: string) => Suggestion[];
  /** It's past midnight: today's puzzle is a newer one. */
  newDay: boolean;
  onNewDay: () => void;
  onCountdownDone: () => void;
  /** A friend's challenge for this day's song. */
  challenge?: Challenge;
};

function DailyGame({
  puzzle,
  songs,
  byId,
  suggest,
  newDay,
  onNewDay,
  onCountdownDone,
  challenge,
}: GameProps) {
  const song = byId.get(puzzle.songId)!;
  const [state, setState] = useState(() => startDaily(puzzle, loadSaved()));
  const latest = useRef(state);
  const update = useCallback((change: (s: DailyState) => DailyState) => {
    const next = change(latest.current);
    if (next !== latest.current) {
      latest.current = next;
      save(next);
      setState(next);
    }
    return next;
  }, []);

  // Save the starting state straight away: a new day's round replaces yesterday's.
  useEffect(() => save(latest.current), []);

  const round = state.game.round;
  const over = isOver(round);

  // Everyone gets the same song, so a preview that won't load can't be swapped: offer a retry.
  const { ready, failed, retry } = usePreview(song);

  const getRound = useCallback(() => latest.current.game.round, []);
  const songFor = useCallback((id: string) => byId.get(id)!, [byId]);
  const dispatch = useCallback(
    (event: RoundEvent) => update((s) => applyDailyEvent(s, event)).game.round,
    [update],
  );
  const { message, previewPlaying, playPreview, stopPreview, onPlay, onSkip, onGuess } =
    useRoundControls({ getRound, songFor, dispatch, ready });

  useShortcuts({
    play: over ? (previewPlaying ? stopPreview : playPreview) : onPlay,
    skip: over ? undefined : onSkip,
  });

  // Past midnight with this round untouched: move straight on to today's song.
  const untouched = isFresh(round);
  useEffect(() => {
    if (newDay && untouched) onNewDay();
  }, [newDay, untouched, onNewDay]);

  const nextAt = useMemo(() => startOfDay(DAILY_TZ, addDays(puzzle.date, 1)), [puzzle.date]);
  const share = over
    ? shareText(
        puzzle.number,
        round,
        roundMarks(round, song, songs),
        `${location.origin}${location.pathname}#/daily`,
      )
    : '';

  return (
    <div className="daily">
      <div className="daily__bar">
        <h2 className="daily__title gilt page-heading">Daily Song #{puzzle.number}</h2>
        <p className="streak">
          Streak <strong>{currentStreak(state.stats, puzzle.number)}</strong>
          <span aria-hidden="true"> · </span>
          <span className="visually-hidden">, </span>
          Best <strong>{state.stats.best}</strong>
        </p>
      </div>

      {failed && (
        <div className="notice" role="alert">
          <p>Today’s song isn’t loading. Check your connection, then try again.</p>
          <button type="button" className="button" onClick={retry}>
            Try again
          </button>
        </div>
      )}

      {over ? (
        <>
          {challenge && <ChallengeVerdict challenge={challenge} round={round} />}
          <ResultCard
            song={song}
            round={round}
            playing={previewPlaying}
            ready={ready}
            onTogglePreview={previewPlaying ? stopPreview : playPreview}
            challenge={{ mode: 'daily', date: puzzle.date }}
            focusOnMount={!challenge}
          />
          <div className="daily__next">
            <ShareButton text={share} />
            {newDay ? (
              <>
                <p>A new Daily Song is ready.</p>
                <button type="button" className="button button--primary" onClick={onNewDay}>
                  Play today’s song <span aria-hidden="true">→</span>
                </button>
              </>
            ) : (
              <p>
                Next song in <Countdown until={nextAt} onDone={onCountdownDone} />
              </p>
            )}
          </div>
          <DailyStats stats={state.stats} today={puzzle.number} round={round} />
        </>
      ) : (
        <>
          {challenge ? (
            <p className="daily__intro">
              <strong>{challengeTitle(challenge)}.</strong> {challengeIntro(challenge)} It’s today’s
              Daily Song, so you get one go and it counts toward your stats.
            </p>
          ) : (
            <p className="daily__intro">Everyone gets the same song today, and you get one go.</p>
          )}
          <RoundStage
            round={round}
            ready={ready}
            message={message}
            suggest={suggest}
            onPlay={onPlay}
            onGuess={onGuess}
            onSkip={onSkip}
          />
        </>
      )}
    </div>
  );
}

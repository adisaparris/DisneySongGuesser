/**
 * A challenge link, #/c/<code>. The friend plays the sender's round (the same
 * song and the same clips), then sees how the two of them compare. A Daily
 * challenge for today opens the friend's own Daily instead, so it can't spoil
 * their day; one for an earlier day plays like any other challenge.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import ChallengeVerdict from '../components/ChallengeVerdict';
import ResultCard from '../components/ResultCard';
import RoundStage from '../components/RoundStage';
import { useShortcuts } from '../components/shortcuts';
import { usePreview } from '../components/usePreview';
import { useRoundControls } from '../components/useRoundControls';
import { APP_NAME, DAILY_TZ } from '../config';
import type { Song } from '../data/schema';
import { useDailySchedule, useSongs } from '../data/useSongs';
import {
  challengeIntro,
  challengeTitle,
  decodeChallenge,
  roundFromChallenge,
  type Challenge,
} from '../game/challenge';
import { dateKeyIn, longDate } from '../game/dates';
import {
  isOver,
  isRoundState,
  roundReducer,
  settle,
  type RoundEvent,
  type RoundState,
} from '../game/round';
import { createMovieSuggester, createSuggester } from '../game/suggest';
import { store } from '../storage';
import Daily from './Daily';
import './Challenge.css';

type SavedChallenge = { code: string; round: RoundState };

function isSavedChallenge(value: unknown): value is SavedChallenge {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.code === 'string' && isRoundState(v.round);
}

/** A link that can't be played, and where to go instead. */
function Problem({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="notice challenge-problem">
      <h2>{title}</h2>
      {children}
      <p>
        <Link to="/">Play Unlimited instead</Link>
      </p>
    </div>
  );
}

export default function ChallengePage() {
  const { code = '' } = useParams();
  const decoded = useMemo(() => decodeChallenge(code), [code]);
  if (!decoded.ok) {
    return decoded.reason === 'version' ? (
      <Problem title="This challenge link is from another version">
        <p>
          Reload the page to get the latest {APP_NAME}. If the link still won’t open, ask for a new
          one.
        </p>
      </Problem>
    ) : (
      <Problem title="This challenge link doesn’t work">
        <p>It may have been cut off when it was copied. Ask your friend to send it again.</p>
      </Problem>
    );
  }
  return <ChallengeLoader key={code} code={code} challenge={decoded.challenge} />;
}

function ChallengeLoader({ code, challenge }: { code: string; challenge: Challenge }) {
  const songs = useSongs();
  const schedule = useDailySchedule();
  const [today] = useState(() => dateKeyIn(DAILY_TZ));
  const daily = challenge.mode === 'daily';
  const error = songs.error ?? (daily ? schedule.error : null);

  if (error) {
    return (
      <div className="notice" role="alert">
        <p>Couldn’t open the challenge. Check your connection, then try again.</p>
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
  if (!songs.songs || (daily && !schedule.data)) {
    return <p className="notice">Opening the challenge…</p>;
  }

  const song = songs.songs.find((s) => s.id === challenge.songId);
  if (!song) {
    return (
      <Problem title="This challenge’s song has left the book">
        <p>It isn’t in the songbook any more, so the challenge can’t be played.</p>
      </Problem>
    );
  }

  if (daily && challenge.date) {
    if (challenge.date > today) {
      return (
        <Problem title="This Daily Song isn’t out yet">
          <p>The challenge is for the Daily Song on {longDate(challenge.date)}. Come back then.</p>
        </Problem>
      );
    }
    // Today's song: play it as the friend's own Daily, so it counts once and isn't spoiled.
    if (challenge.date === today && schedule.data?.days[today] === song.id) {
      return <Daily challenge={challenge} />;
    }
  }

  return <ChallengeGame code={code} challenge={challenge} songs={songs.songs} song={song} />;
}

type GameProps = { code: string; challenge: Challenge; songs: Song[]; song: Song };

function ChallengeGame({ code, challenge, songs, song }: GameProps) {
  const answer = challenge.mode === 'movie' ? 'movie' : 'song';
  const suggest = useMemo(
    () => (answer === 'movie' ? createMovieSuggester(songs) : createSuggester(songs)),
    [answer, songs],
  );

  // Picks up where the friend left off with this link: a reload never replays it.
  const [round, setRound] = useState(() => {
    const saved = store.read('challenge:game', isSavedChallenge);
    return saved && saved.code === code && saved.round.songId === song.id
      ? settle(saved.round)
      : roundFromChallenge(challenge);
  });
  const latest = useRef(round);
  useEffect(() => store.write('challenge:game', { code, round: latest.current }), [code]);
  const dispatch = useCallback(
    (event: RoundEvent) => {
      const next = roundReducer(latest.current, event);
      if (next !== latest.current) {
        latest.current = next;
        store.write('challenge:game', { code, round: next });
        setRound(next);
      }
      return next;
    },
    [code],
  );

  // The song is the challenge, so one that won't load can't be swapped: offer a retry.
  const { ready, failed, retry } = usePreview(song);
  const getRound = useCallback(() => latest.current, []);
  const songFor = useCallback(() => song, [song]);
  const { message, previewPlaying, playPreview, stopPreview, onPlay, onSkip, onGuess } =
    useRoundControls({ getRound, songFor, dispatch, ready, answer });

  const over = isOver(round);
  useShortcuts({
    play: over ? (previewPlaying ? stopPreview : playPreview) : onPlay,
    skip: over ? undefined : onSkip,
  });

  const task = answer === 'movie' ? 'Name the movie or show this song is from.' : 'Name this song.';
  const pastDaily =
    challenge.mode === 'daily' && challenge.date
      ? ` It was the Daily Song on ${longDate(challenge.date)}.`
      : '';

  return (
    <div className="challenge">
      <h2 className="challenge__title gilt page-heading">{challengeTitle(challenge)}</h2>

      {failed && (
        <div className="notice" role="alert">
          <p>The song isn’t loading. Check your connection, then try again.</p>
          <button type="button" className="button" onClick={retry}>
            Try again
          </button>
        </div>
      )}

      {over ? (
        <>
          <ChallengeVerdict challenge={challenge} round={round} />
          <ResultCard
            song={song}
            round={round}
            playing={previewPlaying}
            ready={ready}
            onTogglePreview={previewPlaying ? stopPreview : playPreview}
            answer={answer}
            challenge={{ mode: challenge.mode, date: challenge.date }}
            focusOnMount={false}
          />
          <p className="challenge__more">
            {answer === 'movie' ? (
              <Link to="/movie">Play more Guess the Movie</Link>
            ) : (
              <Link to="/">Play more songs in Unlimited</Link>
            )}
          </p>
        </>
      ) : (
        <>
          <p className="challenge__intro">
            {task}
            {pastDaily} {challengeIntro(challenge)}
          </p>
          <RoundStage
            round={round}
            ready={ready}
            message={message}
            suggest={suggest}
            onPlay={onPlay}
            onGuess={onGuess}
            onSkip={onSkip}
            answer={answer}
          />
        </>
      )}
    </div>
  );
}

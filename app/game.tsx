"use client";

import {
  CSSProperties,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ANSWERS, isValidGuess } from "./words";
import {
  answerForDay,
  easternDayNumber,
  formatCountdown,
  puzzleNumber,
  secondsUntilNextEasternMidnight,
} from "./daily";

const WORD_LENGTH = 5;
const MAX_GUESSES = 8;
const MAX_LETTER_HINTS = 3;
const WORDLIST_UNLOCK_GUESS = 4; // word-list hint available after the 4th guess
const STORAGE_KEY = "wordle-grandparents-v1";

type LetterState = "correct" | "present" | "absent" | "empty";

const FINAL_COLORS: Record<"correct" | "present" | "absent", string> = {
  correct: "#6aaa64",
  present: "#c9b458",
  absent: "#787c7e",
};

// Standard Wordle scoring: greens first, then yellows limited by remaining counts.
function scoreGuess(guess: string, answer: string): LetterState[] {
  const result: LetterState[] = Array(WORD_LENGTH).fill("absent");
  const counts: Record<string, number> = {};
  for (const ch of answer) counts[ch] = (counts[ch] ?? 0) + 1;

  for (let i = 0; i < WORD_LENGTH; i++) {
    if (guess[i] === answer[i]) {
      result[i] = "correct";
      counts[guess[i]]--;
    }
  }
  for (let i = 0; i < WORD_LENGTH; i++) {
    if (result[i] === "correct") continue;
    if (counts[guess[i]] > 0) {
      result[i] = "present";
      counts[guess[i]]--;
    }
  }
  return result;
}

function sameScore(a: LetterState[], b: LetterState[]): boolean {
  for (let i = 0; i < WORD_LENGTH; i++) if (a[i] !== b[i]) return false;
  return true;
}

const KEY_ROWS = [
  "qwertyuiop".split(""),
  "asdfghjkl".split(""),
  ["enter", ..."zxcvbnm".split(""), "back"],
];

type SavedState = { day: number; guesses: string[]; revealedLetters: string[] };

export default function Game() {
  const [day, setDay] = useState<number | null>(null);
  const [answer, setAnswer] = useState<string>("");
  const [guesses, setGuesses] = useState<string[]>([]);
  const [current, setCurrent] = useState("");
  const [revealedLetters, setRevealedLetters] = useState<string[]>([]);
  const [toast, setToast] = useState("");
  const [invalidRow, setInvalidRow] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showWordList, setShowWordList] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flash = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 1700);
  }, []);

  // ---- Load today's puzzle (and any saved progress) on mount. ----
  const loadDay = useCallback((dayNumber: number) => {
    setDay(dayNumber);
    setAnswer(answerForDay(dayNumber));
    setCurrent("");
    setToast("");

    let restored = false;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved: SavedState = JSON.parse(raw);
        if (saved.day === dayNumber) {
          setGuesses(saved.guesses ?? []);
          setRevealedLetters(saved.revealedLetters ?? []);
          restored = true;
        }
      }
    } catch {
      // ignore corrupt storage
    }
    if (!restored) {
      setGuesses([]);
      setRevealedLetters([]);
    }
  }, []);

  useEffect(() => {
    loadDay(easternDayNumber());
  }, [loadDay]);

  // ---- Persist progress whenever it changes. ----
  useEffect(() => {
    if (day === null) return;
    try {
      const data: SavedState = { day, guesses, revealedLetters };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // ignore
    }
  }, [day, guesses, revealedLetters]);

  // ---- Countdown to the next word; also rolls over at Eastern midnight. ----
  useEffect(() => {
    if (day === null) return;
    const tick = () => {
      const today = easternDayNumber();
      if (today !== day) {
        loadDay(today); // new day — fresh word
      }
      setSecondsLeft(secondsUntilNextEasternMidnight());
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [day, loadDay]);

  // ---- Derived game status. ----
  const won =
    guesses.length > 0 && guesses[guesses.length - 1] === answer;
  const lost = !won && guesses.length >= MAX_GUESSES;
  const gameOver = won || lost;

  const submitGuess = useCallback(() => {
    if (!answer || gameOver) return;
    if (current.length !== WORD_LENGTH) {
      flash("Not enough letters");
      setInvalidRow(true);
      setTimeout(() => setInvalidRow(false), 600);
      return;
    }
    if (!isValidGuess(current)) {
      flash("Not in word list");
      setInvalidRow(true);
      setTimeout(() => setInvalidRow(false), 600);
      return;
    }

    const nextGuesses = [...guesses, current];
    setGuesses(nextGuesses);
    setCurrent("");

    if (current === answer) {
      setToast("Splendid!");
    } else if (nextGuesses.length >= MAX_GUESSES) {
      setToast(answer.toUpperCase());
    }
  }, [answer, current, guesses, gameOver, flash]);

  const handleKey = useCallback(
    (raw: string) => {
      if (gameOver || showHelp || showWordList) return;
      const key = raw.toLowerCase();
      if (key === "enter") {
        submitGuess();
      } else if (key === "back" || key === "backspace") {
        setCurrent((c) => c.slice(0, -1));
      } else if (/^[a-z]$/.test(key) && current.length < WORD_LENGTH) {
        setCurrent((c) => c + key);
      }
    },
    [current.length, gameOver, showHelp, showWordList, submitGuess]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") {
        setShowHelp(false);
        setShowWordList(false);
        return;
      }
      handleKey(e.key);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleKey]);

  // Letters the player has already discovered (correct or present in any guess).
  const discoveredLetters = useMemo(() => {
    const set = new Set<string>();
    for (const g of guesses) {
      const st = scoreGuess(g, answer);
      for (let i = 0; i < WORD_LENGTH; i++) {
        if (st[i] === "correct" || st[i] === "present") set.add(g[i]);
      }
    }
    return set;
  }, [guesses, answer]);

  // ---- Hint #1: reveal a letter that is IN the word (without its position). ----
  const useLetterHint = useCallback(() => {
    if (!answer || gameOver) return;
    if (revealedLetters.length >= MAX_LETTER_HINTS) return;
    const known = new Set<string>([...discoveredLetters, ...revealedLetters]);
    const candidates = Array.from(new Set(answer.split(""))).filter(
      (ch) => !known.has(ch)
    );
    if (candidates.length === 0) {
      flash("You've already found every letter!");
      return;
    }
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    setRevealedLetters((r) => [...r, pick]);
  }, [answer, gameOver, revealedLetters, discoveredLetters, flash]);

  // ---- Hint #2: every word still possible given all the clues so far. ----
  const possibleWords = useMemo(() => {
    if (!answer || guesses.length < WORDLIST_UNLOCK_GUESS) return [];
    const guessScores = guesses.map((g) => scoreGuess(g, answer));
    return ANSWERS.filter((w) =>
      guesses.every((g, i) => sameScore(scoreGuess(g, w), guessScores[i]))
    );
  }, [answer, guesses]);

  const wordListUnlocked = guesses.length >= WORDLIST_UNLOCK_GUESS;

  if (day === null || !answer) {
    return <div className="game" />;
  }

  // Keyboard colouring (best state wins).
  const keyStates: Record<string, LetterState> = {};
  const rank: Record<LetterState, number> = {
    empty: 0,
    absent: 1,
    present: 2,
    correct: 3,
  };
  for (const guess of guesses) {
    const states = scoreGuess(guess, answer);
    for (let i = 0; i < WORD_LENGTH; i++) {
      const ch = guess[i];
      if (!keyStates[ch] || rank[states[i]] > rank[keyStates[ch]]) {
        keyStates[ch] = states[i];
      }
    }
  }

  const revealRowIdx = guesses.length - 1;
  const countdown = formatCountdown(secondsLeft);
  const sortedRevealed = [...revealedLetters].sort();

  return (
    <div className="game">
      <header className="header">
        <button
          className="header__btn header__help"
          onClick={() => setShowHelp(true)}
        >
          Help
        </button>
        <h1 className="header__title">Wordle</h1>
        <span className="header__day">No. {puzzleNumber(day)}</span>
      </header>

      <div className="main">
        <div className="board-container">
          <div className="board">
            {Array.from({ length: MAX_GUESSES }).map((_, rowIdx) => {
              const guess = guesses[rowIdx];
              const isCurrentRow = rowIdx === guesses.length && !gameOver;
              const isRevealRow = rowIdx === revealRowIdx;
              const states = guess ? scoreGuess(guess, answer) : null;

              return (
                <div
                  key={rowIdx}
                  className={`row${
                    isCurrentRow && invalidRow ? " row--invalid" : ""
                  }`}
                >
                  {Array.from({ length: WORD_LENGTH }).map((_, colIdx) => {
                    let letter = "";
                    let cls = "tile";
                    const style: CSSProperties = {};

                    if (guess) {
                      const st = states![colIdx] as
                        | "correct"
                        | "present"
                        | "absent";
                      letter = guess[colIdx];
                      cls += ` tile--${st}`;
                      if (isRevealRow) {
                        cls += " tile--reveal";
                        style.animationDelay = `${colIdx * 0.3}s`;
                        (style as Record<string, string>)["--final-bg"] =
                          FINAL_COLORS[st];
                        (style as Record<string, string>)["--final-border"] =
                          FINAL_COLORS[st];
                      }
                    } else if (isCurrentRow && colIdx < current.length) {
                      letter = current[colIdx];
                      cls += " tile--filled";
                    }

                    return (
                      <div key={colIdx} className={cls} style={style}>
                        {letter}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>

        <div className="controls">
          <div className="tools">
            {gameOver ? (
              <div className="result">
                <div className="result__msg">
                  {won
                    ? "🎉 You solved it!"
                    : `Today's word was ${answer.toUpperCase()}`}
                </div>
                <div className="countdown">
                  Next word in <strong>{countdown}</strong>
                </div>
              </div>
            ) : (
              <>
                <div className="hint-row">
                  <button
                    className="hint-btn"
                    onClick={useLetterHint}
                    disabled={revealedLetters.length >= MAX_LETTER_HINTS}
                  >
                    💡 Letter hint ({MAX_LETTER_HINTS - revealedLetters.length}{" "}
                    left)
                  </button>
                  <button
                    className="hint-btn"
                    onClick={() => setShowWordList(true)}
                    disabled={!wordListUnlocked}
                    title={
                      wordListUnlocked
                        ? "Show every word still possible"
                        : `Unlocks after your ${WORDLIST_UNLOCK_GUESS}th guess`
                    }
                  >
                    📋 Possible words
                    {!wordListUnlocked
                      ? ` (after guess ${WORDLIST_UNLOCK_GUESS})`
                      : ` (${possibleWords.length})`}
                  </button>
                </div>
                {sortedRevealed.length > 0 && (
                  <div className="hint-line">
                    The word contains:{" "}
                    <strong>
                      {sortedRevealed.map((c) => c.toUpperCase()).join("  ")}
                    </strong>
                  </div>
                )}
                <div className="countdown countdown--small">
                  New word in {countdown}
                </div>
              </>
            )}
          </div>

          <div className="keyboard">
            {KEY_ROWS.map((row, i) => (
              <div key={i} className="keyboard__row">
                {i === 1 && <div className="key-spacer" />}
                {row.map((key) => {
                  const isAction = key === "enter" || key === "back";
                  const state = keyStates[key];
                  let cls = "key";
                  if (isAction) cls += " key--wide";
                  if (state && state !== "empty") cls += ` key--${state}`;
                  return (
                    <button
                      key={key}
                      className={cls}
                      onClick={() => handleKey(key)}
                      aria-label={key === "back" ? "Delete" : key}
                    >
                      {key === "back" ? "⌫" : key === "enter" ? "Enter" : key}
                    </button>
                  );
                })}
                {i === 1 && <div className="key-spacer" />}
              </div>
            ))}
          </div>
        </div>
      </div>

      {toast && (
        <div className="toaster">
          <div className="toast">{toast}</div>
        </div>
      )}

      {showHelp && (
        <HelpModal onClose={() => setShowHelp(false)} />
      )}

      {showWordList && (
        <WordListModal
          words={possibleWords}
          onClose={() => setShowWordList(false)}
        />
      )}
    </div>
  );
}

function HelpModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal__head">
          <h2 className="modal__title">How to Play</h2>
          <button className="modal__close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <p className="modal__p">
          Guess the secret 5-letter word. You have <strong>8 tries</strong>.
          Type a word using the keyboard and press <strong>Enter</strong>. After
          each guess, the colour of the tiles tells you how close you were.
        </p>

        <div className="modal__examples">
          <div className="modal__example">
            <span className="legend-tile legend-tile--correct">A</span>
            <span>
              <strong>Green</strong> — this letter is correct and in the right
              spot.
            </span>
          </div>
          <div className="modal__example">
            <span className="legend-tile legend-tile--present">E</span>
            <span>
              <strong>Yellow</strong> — this letter is in the word, but in a
              different spot.
            </span>
          </div>
          <div className="modal__example">
            <span className="legend-tile legend-tile--absent">T</span>
            <span>
              <strong>Grey</strong> — this letter is not in the word at all.
            </span>
          </div>
        </div>

        <h3 className="modal__subtitle">Two kinds of hints</h3>
        <p className="modal__p">
          <span className="modal__hint-name">💡 Letter hint</span>
          <br />
          Stuck? This tells you <strong>one letter that is in the word</strong>,
          but it does <em>not</em> tell you where it goes — that part is still up
          to you. You can use it up to <strong>3 times</strong> each day. The
          letters you&apos;ve been given appear under the buttons.
        </p>
        <p className="modal__p">
          <span className="modal__hint-name">📋 Possible words</span>
          <br />
          This one is a bigger help, so it only unlocks{" "}
          <strong>after your 4th guess</strong>. It shows a list of{" "}
          <strong>every word that still fits all the clues</strong> so far — the
          answer is somewhere in that list. Use it to narrow things down when
          you&apos;re really stuck.
        </p>

        <h3 className="modal__subtitle">A new word every day</h3>
        <p className="modal__p">
          There is one puzzle per day. A brand-new word appears each night at
          midnight (Eastern time) — the countdown shows how long until the next
          one. Your progress is saved automatically, so you can close the page
          and come back.
        </p>

        <button className="modal__done" onClick={onClose}>
          Got it!
        </button>
      </div>
    </div>
  );
}

function WordListModal({
  words,
  onClose,
}: {
  words: string[];
  onClose: () => void;
}) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal__head">
          <h2 className="modal__title">Possible Words</h2>
          <button className="modal__close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <p className="modal__p">
          These are all the words that still fit every clue so far. The answer is
          one of them.
        </p>
        <div className="wordlist">
          {words.map((w) => (
            <span key={w} className="wordlist__item">
              {w}
            </span>
          ))}
        </div>
        <button className="modal__done" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

import { ANSWERS, ALLOWED } from "./wordlists";

export { ANSWERS };

// A guess is valid if it's a possible answer or in the wider accepted-guess list.
export const VALID_GUESSES = new Set<string>([...ANSWERS, ...ALLOWED]);

export function randomAnswer(): string {
  return ANSWERS[Math.floor(Math.random() * ANSWERS.length)];
}

export function isValidGuess(word: string): boolean {
  return VALID_GUESSES.has(word.toLowerCase());
}

import { playAnswerSound } from '../common/answerSound';
import { getSettings } from '../common/storage';

// For exercises that do not already hold the settings object.
export function playSavedAnswerSound(correct: boolean): void {
  void getSettings()
    .then((s) => playAnswerSound(correct, s.answerSounds))
    .catch(() => undefined);
}

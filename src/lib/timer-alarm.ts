// One element for the whole page, so a gesture that unlocks it (Start, or turning the sound on) still counts after
// the timer remounts with a new duration.
let alarm: HTMLAudioElement | null = null;
let isUnlocked = false;

function getAlarm(): HTMLAudioElement {
  alarm ??= new Audio("/pourTea.mp3");
  return alarm;
}

/**
 * Call only inside a user gesture. Safari (iOS above all) refuses play() outside one: playing and stopping the element
 * here unlocks it, so the alarm can sound from the countdown later. It runs once, since every play() on iOS pauses
 * whatever music the user is listening to.
 */
export function unlockAlarm(): void {
  if (isUnlocked) {
    return;
  }
  isUnlocked = true;
  const audio = getAlarm();
  audio.play().catch(() => {});
  audio.pause();
  audio.currentTime = 0;
}

export function playAlarm(): void {
  // A refused playback (autoplay rules, no audio output) must not surface as an unhandled rejection.
  getAlarm()
    .play()
    .catch(() => {});
}

export function stopAlarm(): void {
  if (!alarm) {
    return;
  }
  alarm.pause();
  alarm.currentTime = 0;
}

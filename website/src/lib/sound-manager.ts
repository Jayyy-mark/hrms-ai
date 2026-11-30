"use client";

const SOUND_SRC = "/sounds/notification_song_s3.mp3";

let audioInstance: HTMLAudioElement | null = null;
let audioUnlocked = false;
let unlockBound = false;

function getAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined" || typeof Audio === "undefined") return null;
  if (!audioInstance) {
    audioInstance = new Audio(SOUND_SRC);
    audioInstance.preload = "auto";
    audioInstance.volume = 0.85;
  }
  return audioInstance;
}

export function bindWebsiteAudioUnlock(): () => void {
  if (typeof window === "undefined" || unlockBound) return () => {};
  unlockBound = true;

  const unlock = () => {
    if (audioUnlocked) return;
    const audio = getAudio();
    if (!audio) return;
    const prevVol = audio.volume;
    audio.volume = 0;
    audio
      .play()
      .then(() => {
        audio.pause();
        audio.currentTime = 0;
        audio.volume = prevVol;
        audioUnlocked = true;
      })
      .catch(() => {
        audio.volume = prevVol;
      });
  };

  window.addEventListener("pointerdown", unlock, { passive: true });
  window.addEventListener("keydown", unlock, { passive: true });

  return () => {
    unlockBound = false;
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
}

export async function playWebsiteNotificationSound(): Promise<void> {
  const audio = getAudio();
  if (!audio) return;
  try {
    audio.pause();
    audio.currentTime = 0;
    audio.volume = 0.85;
    await audio.play();
  } catch {
    // Browser autoplay policy may block before first user interaction
  }
}

export async function previewWebsiteNotificationSound(): Promise<void> {
  audioUnlocked = true;
  await playWebsiteNotificationSound();
}

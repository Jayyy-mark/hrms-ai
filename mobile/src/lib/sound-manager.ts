import { Audio } from "expo-av";
import { Platform, Vibration } from "react-native";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const SOUND_ASSET = require("../../assets/sounds/notification_song_s3.mp3");

let cachedSound: Audio.Sound | null = null;
let audioModeConfigured = false;
let loadingPromise: Promise<Audio.Sound | null> | null = null;

async function ensureAudioMode() {
  if (audioModeConfigured) return;
  audioModeConfigured = true;
  try {
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      playsInSilentModeIOS: false,
      staysActiveInBackground: false,
      shouldDuckAndroid: true,
      playThroughEarpieceAndroid: false,
    });
  } catch {
    // Ignore audio mode configuration errors on unsupported platforms
  }
}

async function getSoundInstance(): Promise<Audio.Sound | null> {
  if (cachedSound) return cachedSound;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    try {
      await ensureAudioMode();
      const { sound } = await Audio.Sound.createAsync(SOUND_ASSET, {
        shouldPlay: false,
        volume: 0.9,
      });
      cachedSound = sound;
      return sound;
    } catch {
      return null;
    } finally {
      loadingPromise = null;
    }
  })();

  return loadingPromise;
}

export async function playMobileNotificationAlert(options: {
  sound: boolean;
  vibrate: boolean;
}): Promise<void> {
  if (options.vibrate && Platform.OS !== "web") {
    try {
      Vibration.vibrate(250);
    } catch {
      // ignore vibration failures
    }
  }

  if (!options.sound) return;

  try {
    const sound = await getSoundInstance();
    if (!sound) return;
    await sound.setPositionAsync(0);
    await sound.playAsync();
  } catch {
    // Fallback: reload once if cached sound was unloaded
    cachedSound = null;
    try {
      const fresh = await getSoundInstance();
      if (fresh) {
        await fresh.setPositionAsync(0);
        await fresh.playAsync();
      }
    } catch {
      // ignore playback error
    }
  }
}

export async function previewMobileNotificationSound(): Promise<void> {
  await playMobileNotificationAlert({ sound: true, vibrate: true });
}

export async function unloadMobileNotificationSound(): Promise<void> {
  if (!cachedSound) return;
  try {
    await cachedSound.unloadAsync();
  } catch {
    // ignore
  } finally {
    cachedSound = null;
  }
}

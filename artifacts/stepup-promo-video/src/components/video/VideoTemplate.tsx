import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, type ComponentType } from "react";
import { useVideoPlayer } from "@/lib/video/hooks";
import { Scene1Open } from "./video_scenes/Scene1Open";
import { Scene2Scheduling } from "./video_scenes/Scene2Scheduling";
import { Scene3Tracking } from "./video_scenes/Scene3Tracking";
import { Scene4AI } from "./video_scenes/Scene4AI";
import { Scene5Outro } from "./video_scenes/Scene5Outro";

export const SCENE_DURATIONS: Record<string, number> = {
  open: 4500,
  documentation: 6500,
  ecologicalPlan: 7500,
  sharingAndAi: 8000,
  outro: 6545,
};

const SCENE_COMPONENTS: Record<string, ComponentType> = {
  open: Scene1Open,
  documentation: Scene2Scheduling,
  ecologicalPlan: Scene3Tracking,
  sharingAndAi: Scene4AI,
  outro: Scene5Outro,
};

const SCENE_START_SEC: Record<string, number> = (() => {
  const starts: Record<string, number> = {};
  let elapsed = 0;
  for (const [key, duration] of Object.entries(SCENE_DURATIONS)) {
    starts[key] = elapsed / 1000;
    elapsed += duration;
  }
  return starts;
})();

const SEEK_EPSILON_SEC = 0.18;

export type VideoAspectRatio = "16:9" | "9:16";

export default function VideoTemplate({
  durations = SCENE_DURATIONS,
  loop = true,
  onSceneChange,
  onAudioPlaybackChange,
  muted = false,
  aspectRatio = "16:9",
}: {
  durations?: Record<string, number>;
  loop?: boolean;
  onSceneChange?: (sceneKey: string) => void;
  onAudioPlaybackChange?: (playing: boolean) => void;
  muted?: boolean;
  aspectRatio?: VideoAspectRatio;
} = {}) {
  const { currentSceneKey } = useVideoPlayer({ durations, loop });
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const previousSceneKey = useRef<string | null>(null);
  const audioPlaybackCallback = useRef(onAudioPlaybackChange);
  audioPlaybackCallback.current = onAudioPlaybackChange;

  useEffect(() => {
    onSceneChange?.(currentSceneKey);
  }, [currentSceneKey, onSceneChange]);

  const baseSceneKey = currentSceneKey.replace(/_r[12]$/, "");
  const SceneComponent = SCENE_COMPONENTS[baseSceneKey];

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = 0.42;
    if (previousSceneKey.current !== currentSceneKey) {
      previousSceneKey.current = currentSceneKey;
      const targetTime = SCENE_START_SEC[baseSceneKey] ?? 0;
      if (Math.abs(audio.currentTime - targetTime) > SEEK_EPSILON_SEC) {
        audio.currentTime = targetTime;
      }
    }
    audio.play()
      .then(() => {
        audioPlaybackCallback.current?.(!audio.paused && !audio.muted);
      })
      .catch(() => {
        audioPlaybackCallback.current?.(false);
      });
  }, [currentSceneKey, baseSceneKey, muted]);

  return (
    <>
      <div className="video-canvas" data-ratio={aspectRatio}>
        <div className="absolute inset-0 overflow-hidden bg-[#0F172A]">
          <motion.div
            aria-hidden="true"
            className="absolute -inset-[20%] opacity-30"
            animate={{ rotate: [0, 7, 0], scale: [1, 1.035, 1] }}
            transition={{ duration: 14, repeat: Infinity, ease: "easeInOut" }}
            style={{
              background:
                "radial-gradient(ellipse at 17% 22%, rgba(96,165,250,.3), transparent 34%), radial-gradient(ellipse at 83% 75%, rgba(37,99,235,.2), transparent 38%)",
            }}
          />
        </div>
        <AnimatePresence mode="sync">
          {SceneComponent && <SceneComponent key={currentSceneKey} />}
        </AnimatePresence>
      </div>
      <audio
        className="hidden"
        id="stepup-film-audio"
        ref={audioRef}
        src={`${import.meta.env.BASE_URL}audio/bg_music.mp3`}
        preload="auto"
        autoPlay
        muted={muted}
        onPlay={() => {
          const audio = audioRef.current;
          audioPlaybackCallback.current?.(Boolean(audio && !audio.paused && !audio.muted));
        }}
        onPause={() => audioPlaybackCallback.current?.(false)}
        onError={() => audioPlaybackCallback.current?.(false)}
        onVolumeChange={() => {
          const audio = audioRef.current;
          audioPlaybackCallback.current?.(Boolean(audio && !audio.paused && !audio.muted));
        }}
      />
    </>
  );
}

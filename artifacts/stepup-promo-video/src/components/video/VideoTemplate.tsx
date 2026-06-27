import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { useVideoPlayer } from '@/lib/video/hooks';
import { Scene1Open } from './video_scenes/Scene1Open';
import { Scene2Scheduling } from './video_scenes/Scene2Scheduling';
import { Scene3Tracking } from './video_scenes/Scene3Tracking';
import { Scene4AI } from './video_scenes/Scene4AI';
import { Scene5Outro } from './video_scenes/Scene5Outro';

export const SCENE_DURATIONS: Record<string, number> = {
  open: 5500,
  scheduling: 7000,
  tracking: 7000,
  ai: 7500,
  outro: 6000,
};

const SCENE_COMPONENTS: Record<string, React.ComponentType> = {
  open: Scene1Open,
  scheduling: Scene2Scheduling,
  tracking: Scene3Tracking,
  ai: Scene4AI,
  outro: Scene5Outro,
};

const SCENE_START_SEC: Record<string, number> = (() => {
  const out: Record<string, number> = {};
  let cumulativeMs = 0;
  for (const [key, ms] of Object.entries(SCENE_DURATIONS)) {
    out[key] = cumulativeMs / 1000;
    cumulativeMs += ms;
  }
  return out;
})();

const AUDIO_SEEK_EPSILON_SEC = 0.18;

export default function VideoTemplate({
  durations = SCENE_DURATIONS,
  loop = true,
  onSceneChange,
  muted = false,
}: {
  durations?: Record<string, number>;
  loop?: boolean;
  onSceneChange?: (sceneKey: string) => void;
  muted?: boolean;
} = {}) {
  const { currentScene, currentSceneKey } = useVideoPlayer({ durations, loop });
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    onSceneChange?.(currentSceneKey);
  }, [currentSceneKey, onSceneChange]);

  const baseSceneKey = currentSceneKey.replace(/_r[12]$/, '');
  const sceneIndex = Object.keys(SCENE_DURATIONS).indexOf(baseSceneKey);
  const SceneComponent = SCENE_COMPONENTS[baseSceneKey];

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = 0.45;
    audio.muted = muted;
    const targetTime = SCENE_START_SEC[baseSceneKey] ?? 0;
    if (Math.abs(audio.currentTime - targetTime) > AUDIO_SEEK_EPSILON_SEC) {
      audio.currentTime = targetTime;
    }
    audio.play().catch(() => {});
  }, [currentSceneKey, baseSceneKey, muted]);

  // Persistent background orbs that shift with scene
  const orbPositions = [
    { x: '5vw', y: '5vh', scale: 1.2, opacity: 0.18 },
    { x: '70vw', y: '10vh', scale: 0.9, opacity: 0.14 },
    { x: '20vw', y: '60vh', scale: 1.5, opacity: 0.12 },
    { x: '65vw', y: '55vh', scale: 1.1, opacity: 0.16 },
    { x: '40vw', y: '30vh', scale: 0.8, opacity: 0.1 },
  ];

  const currentOrb = orbPositions[sceneIndex] ?? orbPositions[0];

  return (
    <>
      <div className="relative w-full h-screen overflow-hidden bg-[#0F172A]">
        {/* Persistent animated background gradient */}
        <div className="absolute inset-0 pointer-events-none">
          <motion.div
            className="absolute rounded-full blur-3xl"
            style={{
              width: '50vw',
              height: '50vw',
              background: 'radial-gradient(circle, #3B82F6 0%, transparent 70%)',
            }}
            animate={{
              left: currentOrb.x,
              top: currentOrb.y,
              scale: currentOrb.scale,
              opacity: currentOrb.opacity,
            }}
            transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1] }}
          />
          <motion.div
            className="absolute rounded-full blur-3xl"
            style={{
              width: '30vw',
              height: '30vw',
              background: 'radial-gradient(circle, #1E3A5F 0%, transparent 70%)',
              right: 0,
              bottom: 0,
            }}
            animate={{
              opacity: [0.12, 0.2, 0.12],
            }}
            transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
          />
        </div>

        {/* Scene-specific foreground */}
        <AnimatePresence mode="popLayout">
          {SceneComponent && <SceneComponent key={currentSceneKey} />}
        </AnimatePresence>
      </div>

      <audio
        ref={audioRef}
        src={`${import.meta.env.BASE_URL}audio/bg_music.mp3`}
        preload="auto"
        autoPlay
      />
    </>
  );
}

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Pause, Play, Repeat, Volume2, VolumeX } from "lucide-react";
import VideoTemplate, { SCENE_DURATIONS, type VideoAspectRatio } from "./VideoTemplate";
import { useSceneControls } from "./useSceneControls";

const SCENE_TITLES = ["פתיחה", "תיעוד מהיר", "תוכנית משותפת", "שיתוף ו-AI", "הצטרפות"];

function MeasuredVideoStage({
  aspectRatio,
  children,
}: {
  aspectRatio: VideoAspectRatio;
  children: ReactNode;
}) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const stageWidth = aspectRatio === "16:9" ? 1280 : 720;
  const stageHeight = aspectRatio === "16:9" ? 720 : 1280;
  const scale = viewportSize.width > 0 && viewportSize.height > 0
    ? Math.min(viewportSize.width / stageWidth, viewportSize.height / stageHeight)
    : 0;

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const measure = () => {
      const { width, height } = viewport.getBoundingClientRect();
      setViewportSize((previous) => (
        previous.width === width && previous.height === height
          ? previous
          : { width, height }
      ));
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={viewportRef} className="video-stage-viewport">
      <div
        className="video-virtual-stage"
        style={{
          width: stageWidth,
          height: stageHeight,
          transform: `translate(-50%, -50%) scale(${scale})`,
        }}
      >
        {children}
      </div>
    </div>
  );
}

function useElapsed(tick: number, activeDuration: number, activeIndex: number, stopped: boolean) {
  const [elapsed, setElapsed] = useState(0);
  const startRef = useRef(0);
  useEffect(() => {
    if (stopped) return;
    setElapsed(0);
    startRef.current = performance.now();
    const timer = window.setInterval(() => {
      setElapsed(Math.min(activeDuration, performance.now() - startRef.current));
    }, 80);
    return () => window.clearInterval(timer);
  }, [tick, activeDuration, activeIndex, stopped]);
  return elapsed;
}

function ControlButton({
  label,
  pressed,
  onClick,
  disabled = false,
  children,
}: {
  label: string;
  pressed?: boolean;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="dock-button inline-flex items-center justify-center gap-2"
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export default function VideoWithControls() {
  const isIframed = typeof window !== "undefined" && window.self !== window.top;
  const {
    sceneKeys,
    activeIndex,
    locked,
    mountKey,
    tick,
    durations,
    activeDuration,
    onSceneChange,
    jumpTo,
    toggleLock,
  } = useSceneControls(SCENE_DURATIONS);
  const [aspectRatio, setAspectRatio] = useState<VideoAspectRatio>(() => (
    typeof window !== "undefined" && window.matchMedia("(orientation: portrait)").matches
      ? "9:16"
      : "16:9"
  ));
  const [muted, setMuted] = useState(false);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [stopped, setStopped] = useState(false);
  const stopCalledRef = useRef(false);
  const elapsed = useElapsed(tick, activeDuration, activeIndex, stopped);

  const handleStop = useCallback(() => {
    if (stopCalledRef.current) return;
    stopCalledRef.current = true;
    window.stopRecording?.();
    setAudioPlaying(false);
    setStopped(true);
  }, []);

  const handleRestart = useCallback(() => {
    stopCalledRef.current = false;
    setStopped(false);
    setAudioPlaying(false);
    jumpTo(activeIndex);
  }, [activeIndex, jumpTo]);

  const handleAudioToggle = useCallback(() => {
    const audio = document.querySelector<HTMLAudioElement>("#stepup-film-audio");
    if (!audio) {
      setAudioPlaying(false);
      return;
    }

    if (audioPlaying && !audio.muted && !audio.paused) {
      audio.muted = true;
      setMuted(true);
      setAudioPlaying(false);
      return;
    }

    // Call play() directly from this click handler: this is the user-gesture
    // path for browsers that reject audible autoplay.
    audio.muted = false;
    setMuted(false);
    audio.play()
      .then(() => setAudioPlaying(!audio.paused && !audio.muted))
      .catch(() => setAudioPlaying(false));
  }, [audioPlaying]);

  if (!isIframed) {
    return (
      <div className="video-export-stage">
        <MeasuredVideoStage aspectRatio="16:9">
          <VideoTemplate />
        </MeasuredVideoStage>
      </div>
    );
  }

  return (
    <main className="video-workspace" lang="he" dir="rtl">
      <section
        className="video-frame-shell"
        data-ratio={aspectRatio}
        aria-label="תצוגת סרטון StepUp"
      >
        {!stopped && (
          <MeasuredVideoStage aspectRatio={aspectRatio}>
            <VideoTemplate
              key={mountKey}
              durations={durations}
              loop
              muted={muted}
              aspectRatio={aspectRatio}
              onSceneChange={onSceneChange}
              onAudioPlaybackChange={setAudioPlaying}
            />
          </MeasuredVideoStage>
        )}
        {stopped && (
          <div
            className="absolute inset-0 z-20 grid place-items-center bg-[#0F172A]/95 p-8 text-center text-white"
            role="status"
            dir="rtl"
          >
            <div>
              <img
                className="brand-mark mx-auto mb-5"
                src={`${import.meta.env.BASE_URL}favicon.svg`}
                alt=""
              />
              <p className="m-0 text-[clamp(20px,4cqw,44px)] font-extrabold">הסרטון נעצר</p>
              <p className="mt-2 text-[clamp(14px,2cqw,22px)] text-slate-300">ההקלטה הסתיימה. אפשר להפעיל מחדש מהבקרים.</p>
            </div>
          </div>
        )}
      </section>

      <nav className="video-control-dock" aria-label="פקדי הסרטון">
        <div className="control-group">
          {stopped ? (
            <ControlButton label="הפעלת הסרטון מחדש" onClick={handleRestart}>
              <Play size={17} aria-hidden="true" />
              <span>הפעלה</span>
            </ControlButton>
          ) : (
            <ControlButton label="עצירת האנימציה וההקלטה" onClick={handleStop}>
              <Pause size={17} aria-hidden="true" />
              <span>עצירה</span>
            </ControlButton>
          )}
          <ControlButton
            label={locked ? "ביטול חזרה על הסצנה הנוכחית" : "חזרה על הסצנה הנוכחית"}
            pressed={locked}
            onClick={() => {
              setStopped(false);
              toggleLock();
            }}
          >
            <Repeat size={17} aria-hidden="true" />
            <span>חזרה</span>
          </ControlButton>
          <ControlButton
            label={audioPlaying ? "השתקת מוזיקה" : "הפעלת מוזיקה"}
            pressed={audioPlaying}
            disabled={stopped}
            onClick={handleAudioToggle}
          >
            {audioPlaying ? <Volume2 size={17} aria-hidden="true" /> : <VolumeX size={17} aria-hidden="true" />}
            <span>{audioPlaying ? "מוזיקה פעילה" : "הפעלת מוזיקה"}</span>
          </ControlButton>
        </div>

        <div className="video-progress" aria-label="בחירת סצנה">
          {sceneKeys.map((key, index) => {
            const fill = index < activeIndex ? 100 : index === activeIndex
              ? Math.min(100, (elapsed / Math.max(1, activeDuration)) * 100)
              : 0;
            return (
              <button
                key={key}
                type="button"
                className="scene-segment"
                aria-label={`מעבר לסצנה ${index + 1}: ${SCENE_TITLES[index]}`}
                aria-current={activeIndex === index ? "step" : undefined}
                onClick={() => {
                  setStopped(false);
                  jumpTo(index);
                }}
              >
                <span style={{ width: `${fill}%` }} />
              </button>
            );
          })}
        </div>

        <div className="control-group">
          <span className="dock-status" aria-live="polite">{activeIndex + 1} / {sceneKeys.length}</span>
          <label className="control-group" htmlFor="ratio-select">
            <span className="control-label">יחס מסך</span>
            <select
              id="ratio-select"
              className="ratio-select"
              value={aspectRatio}
              onChange={(event) => setAspectRatio(event.currentTarget.value as VideoAspectRatio)}
            >
              <option value="16:9">16:9 · רחב</option>
              <option value="9:16">9:16 · אנכי</option>
            </select>
          </label>
        </div>
      </nav>
    </main>
  );
}

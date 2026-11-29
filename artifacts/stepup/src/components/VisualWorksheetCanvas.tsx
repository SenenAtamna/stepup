import React from "react";
import {
  ACTIVITY_TYPE_LABELS,
  DIFFICULTY_LABELS,
  VISUAL_WORKSHEET_TEMPLATES,
  type VisualWorksheetData,
} from "@/lib/visual-worksheets";
import { ClinicalWorkDisclaimer } from "@/components/ClinicalWorkDisclaimer";
import type { WorksheetProfessionKey } from "@workspace/stepup-catalog/worksheet-professions";

function SymbolDrawing({ name, size = 56 }: { name: string; size?: number }) {
  const common = {
    fill: "white",
    stroke: "#334155",
    strokeWidth: 3,
    strokeLinejoin: "round" as const,
    strokeLinecap: "round" as const,
  };
  let drawing;
  switch (name) {
    case "circle":
      drawing = <circle cx="32" cy="32" r="20" {...common} />;
      break;
    case "square":
      drawing = <rect x="13" y="13" width="38" height="38" rx="3" {...common} />;
      break;
    case "triangle":
      drawing = <path d="M32 10 55 52H9Z" {...common} />;
      break;
    case "star":
      drawing = <path d="m32 7 7.4 16 17.5 2-13 12 3.5 17L32 45l-15.4 9 3.5-17-13-12 17.5-2Z" {...common} />;
      break;
    case "heart":
      drawing = <path d="M32 53 11 32C-1 16 16 4 28 17l4 5 4-5C48 4 65 16 53 32Z" {...common} />;
      break;
    case "sun":
      drawing = <g {...common}><circle cx="32" cy="32" r="13" /><path d="M32 4v10m0 36v10M4 32h10m36 0h10M12 12l7 7m26 26 7 7m0-40-7 7M19 45l-7 7" fill="none" /></g>;
      break;
    case "flower":
      drawing = <g {...common}><circle cx="32" cy="32" r="8" /><circle cx="32" cy="15" r="8" /><circle cx="49" cy="32" r="8" /><circle cx="32" cy="49" r="8" /><circle cx="15" cy="32" r="8" /></g>;
      break;
    case "cloud":
      drawing = <path d="M15 45h33a10 10 0 0 0 1-20 17 17 0 0 0-32-2 11 11 0 0 0-2 22Z" {...common} />;
      break;
    case "leaf":
      drawing = <g {...common}><path d="M12 49C14 22 31 9 54 10 54 34 43 52 16 53Z" /><path d="m17 49 26-27" fill="none" /></g>;
      break;
    default:
      drawing = <circle cx="32" cy="32" r="19" {...common} />;
  }
  return (
    <svg aria-hidden="true" viewBox="0 0 64 64" width={size} height={size}>
      {drawing}
    </svg>
  );
}

function ColoringScene({ templateId, difficulty }: { templateId: string; difficulty: VisualWorksheetData["difficulty"] }) {
  if (templateId === "coloring-weather") {
    return (
      <svg viewBox="0 0 620 290" className="w-full max-w-2xl" role="img" aria-label="ציור קווי של שמש ועננים לצביעה">
        <g fill="white" stroke="#334155" strokeWidth="3" strokeLinejoin="round">
          <circle cx="310" cy="105" r="54" />
          <path d="M85 218h160a36 36 0 0 0 3-72 61 61 0 0 0-114-7 40 40 0 0 0-49 79Z" />
          <path d="M370 222h160a36 36 0 0 0 3-72 61 61 0 0 0-114-7 40 40 0 0 0-49 79Z" />
          <path d="M310 20v20m0 130v20m-85-85h20m130 0h20m-145-60 15 15m90 90 15 15m0-120-15 15m-90 90-15 15" fill="none" />
          {difficulty === "challenge" && <path d="M120 45q12 10 24 0m18 14q12 10 24 0m300 6q12 10 24 0M310 60v90m-32-45h64" fill="none" />}
        </g>
        <path d="M40 260h540" stroke="#cbd5e1" strokeWidth="2" strokeDasharray="6 8" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 620 300" className="w-full max-w-2xl" role="img" aria-label="ציור קווי של גינה לצביעה">
      <g fill="white" stroke="#334155" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
        <path d="M55 260h510" fill="none" />
        <path d="M118 260V175m-24 25c-2-36 24-47 45-28 4-32 38-34 45 0 22-11 42 9 34 28-4 11-15 17-29 17h-61c-18 0-29-6-34-17Z" />
        <path d="M364 260V180m0 36c-27-2-35-19-26-34 14-4 25 2 26 14 1-25 19-33 35-25 8 17-3 33-24 35m-11-2c-4 17 3 25 17 30" />
        <circle cx="470" cy="86" r="34" />
        <path d="M470 32v14m0 80v14m-54-54h14m80 0h14m-93-39 10 10m58 58 10 10m0-78-10 10m-58 58-10 10" fill="none" />
        <path d="M72 151c18-20 36-20 54 0m176-22c18-20 36-20 54 0m-120-36c14-16 28-16 42 0" fill="none" />
        <circle cx="103" cy="89" r="20" /><circle cx="147" cy="74" r="14" /><circle cx="310" cy="70" r="19" />
        {difficulty === "challenge" && (
          <>
            <path d="M235 255v-22m-9 9c0-15 18-15 18 0m70 18v-28m-10 12c0-16 20-16 20 0m72 16v-20m-8 8c0-13 16-13 16 0" fill="none" />
            <path d="M60 230q20-18 40 0m165 0q20-18 40 0m150 0q20-18 40 0" fill="none" />
          </>
        )}
      </g>
    </svg>
  );
}

function EmotionalCreativeScene({
  difficulty,
}: {
  difficulty: VisualWorksheetData["difficulty"];
}) {
  const count = difficulty === "easy" ? 3 : difficulty === "medium" ? 4 : 5;
  return (
    <svg
      viewBox="0 0 620 330"
      className="w-full max-w-2xl"
      role="img"
      aria-label="צורות פתוחות ורגועות לצביעה או ליצירה חופשית"
      data-testid="emotional-open-creation-preview"
    >
      <g fill="white" stroke="#475569" strokeWidth="3" strokeLinejoin="round">
        {Array.from({ length: count }, (_, index) => {
          const x = 95 + index * (430 / Math.max(1, count - 1));
          const y = index % 2 === 0 ? 115 : 150;
          return (
            <g key={index}>
              <path d={`M${x} ${y - 42}C${x + 52} ${y - 42} ${x + 52} ${y + 42} ${x} ${y + 42}C${x - 52} ${y + 42} ${x - 52} ${y - 42} ${x} ${y - 42}Z`} />
              <circle cx={x} cy={y} r="13" />
            </g>
          );
        })}
        <path d="M45 255c100-30 155 22 265 0s180-28 265 0M55 288h510" fill="none" />
      </g>
    </svg>
  );
}

function CutPasteScene({ templateId, difficulty }: { templateId: string; difficulty: VisualWorksheetData["difficulty"] }) {
  if (templateId === "slp-listening-sequence") {
    const count = difficulty === "easy" ? 3 : difficulty === "medium" ? 4 : 5;
    return (
      <div className="w-full max-w-3xl space-y-5" data-testid="slp-listening-sequence-preview">
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}>
          {Array.from({ length: count }, (_, index) => (
            <div key={`slot-${index}`} className="flex h-20 items-center justify-center rounded-xl border-2 border-slate-400" aria-label={`מקום ${index + 1} ברצף`}>
              <span className="h-2 w-2 rounded-full bg-slate-300" />
            </div>
          ))}
        </div>
        <p className="text-center text-xs font-bold text-slate-500">כרטיסי תמונה לסידור לפי ההוראה</p>
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}>
          {Array.from({ length: count }, (_, index) => (
            <div key={`scene-${index}`} className="flex h-28 items-center justify-center rounded-xl border-2 border-dashed border-slate-400">
              <PlantStageDrawing stage={index} />
            </div>
          ))}
        </div>
      </div>
    );
  }
  const count = difficulty === "easy" ? 3 : difficulty === "medium" ? 4 : 6;
  const pattern = templateId === "cut-paste-pattern"
    ? ["circle", "triangle"]
    : ["circle", "square", "triangle", "star", "heart", "flower"];
  const symbols = Array.from({ length: count }, (_, index) => pattern[index % pattern.length]);
  const cutouts = templateId === "cut-paste-pattern"
    ? Array.from({ length: Math.max(1, count - 2) }, (_, index) => pattern[(index + 2) % pattern.length])
    : [...symbols].reverse();
  return (
    <div className="w-full max-w-2xl space-y-5">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {symbols.map((symbol, index) => (
          <div key={index} className="flex h-24 flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-400">
            {templateId === "cut-paste-pattern" && index >= 2
              ? <span className="text-2xl font-bold text-slate-400">?</span>
              : <SymbolDrawing name={symbol} size={44} />}
          </div>
        ))}
      </div>
      <p className="text-center text-xs font-bold text-slate-500">גוזרים כאן</p>
      <div className="grid grid-cols-2 gap-2 border-t-2 border-dashed border-slate-400 pt-4 sm:grid-cols-3">
        {cutouts.map((symbol, index) => (
          <div key={index} className="flex h-20 items-center justify-center border border-slate-200">
            <SymbolDrawing name={symbol} size={48} />
          </div>
        ))}
      </div>
    </div>
  );
}

function MazeScene({ difficulty }: { difficulty: VisualWorksheetData["difficulty"] }) {
  const size = difficulty === "easy" ? 5 : difficulty === "medium" ? 6 : 7;
  const wallEvery = difficulty === "easy" ? 4 : difficulty === "medium" ? 3 : 2;
  const blocked = Array.from({ length: size * size }, (_, index) => index).filter((index) => {
    const row = Math.floor(index / size);
    const column = index % size;
    const guaranteedRoute = row === 0 || column === size - 1;
    return !guaranteedRoute && index % wallEvery === 1;
  });
  const layout = { size, blocked };
  const cell = 48;
  return (
    <svg
      viewBox={`0 0 ${layout.size * cell} ${layout.size * cell}`}
      className="w-full max-w-lg"
      role="img"
      aria-label={`מבוך ${layout.size} על ${layout.size} עם מסלול מההתחלה לסיום`}
    >
      {Array.from({ length: layout.size * layout.size }, (_, index) => {
        const x = (index % layout.size) * cell;
        const y = Math.floor(index / layout.size) * cell;
        const blocked = layout.blocked.includes(index);
        const start = index === 0;
        const finish = index === layout.size * layout.size - 1;
        return (
          <g key={index}>
            <rect x={x} y={y} width={cell} height={cell} fill={blocked ? "#cbd5e1" : "white"} stroke="#475569" strokeWidth="2" />
            {start && <text x={x + cell / 2} y={y + cell / 2 + 6} textAnchor="middle" fontSize="18" fontWeight="700" aria-hidden="true">ה</text>}
            {finish && <text x={x + cell / 2} y={y + cell / 2 + 6} textAnchor="middle" fontSize="18" fontWeight="700" aria-hidden="true">ס</text>}
          </g>
        );
      })}
    </svg>
  );
}

function PlantStageDrawing({ stage }: { stage: number }) {
  const height = 10 + stage * 7;
  return (
    <svg viewBox="0 0 100 80" width="72" height="58" aria-hidden="true">
      <path d="M12 68h76" fill="none" stroke="#334155" strokeWidth="3" strokeLinecap="round" />
      {stage === 0 ? (
        <ellipse cx="50" cy="62" rx="10" ry="6" fill="white" stroke="#334155" strokeWidth="3" />
      ) : (
        <g fill="white" stroke="#334155" strokeWidth="3" strokeLinejoin="round">
          <path d={`M50 66v-${height}`} fill="none" strokeLinecap="round" />
          <path d={`M50 57q-22-24-32-4 18 15 32 4m0-15q22-24 32-4-18 15-32 4`} />
          {stage >= 3 && (
            <>
              <circle cx="50" cy={54 - height} r="9" />
              <circle cx="50" cy={39 - height} r="8" />
              <circle cx="65" cy={47 - height} r="8" />
              <circle cx="35" cy={47 - height} r="8" />
            </>
          )}
        </g>
      )}
    </svg>
  );
}

function SlpMatchingScene({
  templateId,
  difficulty,
}: {
  templateId: string;
  difficulty: VisualWorksheetData["difficulty"];
}) {
  const count = difficulty === "easy" ? 3 : difficulty === "medium" ? 4 : 5;
  if (templateId === "slp-speech-sounds") {
    return (
      <div className="w-full max-w-2xl space-y-2" data-testid="slp-speech-sounds-preview">
        {Array.from({ length: count }, (_, index) => (
          <div key={index} className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-2 rounded-xl border border-slate-300 p-2">
            <svg viewBox="0 0 100 48" className="h-10 w-full" role="img" aria-label="רמז של צליל">
              <path d="M5 24q10-20 20 0t20 0 20 0 20 0" fill="none" stroke="#334155" strokeWidth="3" strokeLinecap="round" />
            </svg>
            <span className="h-0 w-4 border-t-2 border-dashed border-slate-400" />
            <div className="flex justify-center gap-1" aria-hidden="true">
              {Array.from({ length: index % 3 + 2 }, (_, dot) => <span key={dot} className="h-3 w-3 rounded-full border-2 border-slate-600" />)}
            </div>
            <span className="h-0 w-4 border-t-2 border-dashed border-slate-400" />
            <div className="h-10 rounded-md border-2 border-slate-400" />
          </div>
        ))}
      </div>
    );
  }
  if (templateId === "slp-vocabulary-network") {
    const nodeCount = difficulty === "easy" ? 4 : difficulty === "medium" ? 6 : 8;
    return (
      <svg viewBox="0 0 640 400" className="w-full max-w-2xl" role="img" aria-label="מפת מילים עם כרטיס מרכזי ורמזים חזותיים ריקים" data-testid="slp-vocabulary-network-preview">
        {Array.from({ length: nodeCount }, (_, index) => {
          const angle = (index / nodeCount) * Math.PI * 2 - Math.PI / 2;
          const x = 320 + Math.cos(angle) * 235;
          const y = 200 + Math.sin(angle) * 130;
          return <g key={index}><path d={`M320 200L${x} ${y}`} stroke="#94a3b8" strokeWidth="3" /><circle cx={x} cy={y} r="34" fill="white" stroke="#334155" strokeWidth="3" /></g>;
        })}
        <rect x="257" y="164" width="126" height="72" rx="14" fill="white" stroke="#334155" strokeWidth="3" />
      </svg>
    );
  }
  if (templateId === "slp-dialogue-turns") {
    const turnCount = difficulty === "easy" ? 3 : difficulty === "medium" ? 4 : 5;
    return (
      <div className="w-full max-w-2xl space-y-5" data-testid="slp-dialogue-turns-preview">
        <svg viewBox="0 0 600 220" className="w-full" role="img" aria-label="שתי בועות שיחה ריקות לתרגול הדדי">
          <path d="M35 25h230a20 20 0 0 1 20 20v75a20 20 0 0 1-20 20H120l-45 38v-38H35a20 20 0 0 1-20-20V45a20 20 0 0 1 20-20Z" fill="white" stroke="#334155" strokeWidth="4" />
          <path d="M335 78h230a20 20 0 0 1 20 20v75a20 20 0 0 1-20 20H455l-45 20v-20h-75a20 20 0 0 1-20-20V98a20 20 0 0 1 20-20Z" fill="white" stroke="#334155" strokeWidth="4" />
        </svg>
        <div className="flex justify-center gap-4" aria-hidden="true">
          {Array.from({ length: turnCount }, (_, index) => <span key={index} className={`h-8 w-8 rounded-full border-2 ${index % 2 ? "border-slate-400" : "border-slate-700"}`} />)}
        </div>
      </div>
    );
  }
  if (templateId === "slp-aac-choice-board") {
    const columns = difficulty === "challenge" ? 4 : 3;
    const rows = difficulty === "easy" ? 2 : 3;
    return (
      <div className="w-full max-w-2xl space-y-4" data-testid="slp-aac-choice-board-preview">
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
          {Array.from({ length: columns * rows }, (_, index) => <div key={index} className="h-16 rounded-xl border-2 border-slate-400" />)}
        </div>
        <div className="border-t-2 border-dashed border-slate-300 pt-3">
          <div className="grid grid-cols-3 gap-2">
            {Array.from({ length: 3 }, (_, index) => <div key={index} className="h-14 rounded-lg border-2 border-dashed border-slate-400" />)}
          </div>
        </div>
      </div>
    );
  }
  return null;
}

function MatchingScene({ templateId, difficulty }: { templateId: string; difficulty: VisualWorksheetData["difficulty"] }) {
  if (templateId.startsWith("slp-")) {
    return <SlpMatchingScene templateId={templateId} difficulty={difficulty} />;
  }
  const count = difficulty === "easy" ? 3 : difficulty === "medium" ? 4 : 6;
  const pool = templateId === "matching-objects"
    ? ["sun", "flower", "cloud", "leaf", "heart", "star"]
    : ["circle", "triangle", "square", "star", "heart", "flower"];
  const pairs = pool.slice(0, count);
  const right = [...pairs.slice(2), ...pairs.slice(0, 2)];
  return (
    <div className="grid w-full max-w-2xl grid-cols-[1fr_auto_1fr] items-center gap-x-4 gap-y-2" data-testid="matching-activity-items">
      <p className="text-center text-xs font-bold text-slate-500">מתחילים כאן</p>
      <span />
      <p className="text-center text-xs font-bold text-slate-500">מוצאים זוג</p>
      {pairs.map((symbol, index) => (
        <div key={`pair-${index}`} className="contents">
          <div className="flex h-20 items-center justify-center rounded-xl border-2 border-slate-300">
            <SymbolDrawing name={symbol} />
          </div>
          <div className="h-0 w-10 border-t-2 border-dashed border-slate-300" />
          <div className="flex h-20 items-center justify-center rounded-xl border-2 border-slate-300">
            <SymbolDrawing name={right[index]} />
          </div>
        </div>
      ))}
    </div>
  );
}

function TracingScene({ templateId, difficulty }: { templateId: string; difficulty: VisualWorksheetData["difficulty"] }) {
  const allPaths = templateId === "tracing-paths"
    ? ["M25 35H125V75H225V35H325V75H425", "M25 75C65 5 105 5 145 75S225 145 265 75 345 5 385 75 425 110 450 50", "M25 55H85V25H145V85H205V25H265V85H325V55H425"]
    : ["M25 55C65 15 105 15 145 55S225 95 265 55 345 15 385 55 425 85 450 45", "M25 30Q75 100 125 30T225 30T325 30T425 30", "M25 75C75 75 75 25 125 25S175 75 225 75 275 25 325 25 375 75 425 75"];
  const pathCount = difficulty === "easy" ? 2 : difficulty === "medium" ? 3 : 4;
  const paths = Array.from({ length: pathCount }, (_, index) => allPaths[index % allPaths.length]);
  return (
    <svg viewBox="0 0 475 115" className="w-full max-w-2xl" role="img" aria-label="שלושה מסלולים מקווקווים לתרגול עקיבה">
      {paths.map((path, index) => (
        <g key={path} transform={`translate(0 ${index * 4})`}>
          <circle cx="13" cy={index === 1 ? 30 : 55} r="8" fill="white" stroke="#334155" strokeWidth="2" />
          <path d={path} fill="none" stroke="#64748b" strokeWidth="4" strokeDasharray="3 8" strokeLinecap="round" />
          <path d="M448 48l10 7-10 7" fill="none" stroke="#334155" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      ))}
    </svg>
  );
}

function PhysicalTherapyTrackingScene({
  difficulty,
}: {
  difficulty: VisualWorksheetData["difficulty"];
}) {
  const count = difficulty === "easy" ? 2 : difficulty === "medium" ? 3 : 4;
  return (
    <svg
      viewBox="0 0 475 330"
      className="w-full max-w-2xl"
      role="img"
      aria-label="מסלולים חזותיים החוצים קו אמצע לתרגול מעקב"
      data-testid="pt-visual-tracking-preview"
    >
      <path d="M237 10v310" fill="none" stroke="#cbd5e1" strokeWidth="2" strokeDasharray="6 8" />
      {Array.from({ length: count }, (_, index) => {
        const y = 50 + index * 76;
        const control = index % 2 === 0 ? 20 : 80;
        return (
          <g key={index}>
            <circle cx="20" cy={y} r="8" fill="white" stroke="#334155" strokeWidth="2" />
            <path
              d={`M32 ${y} C120 ${y - control}, 165 ${y + control}, 237 ${y} S355 ${y - control}, 443 ${y}`}
              fill="none"
              stroke="#64748b"
              strokeWidth="4"
              strokeDasharray="5 8"
              strokeLinecap="round"
            />
            <circle cx="455" cy={y} r="8" fill="white" stroke="#334155" strokeWidth="2" />
          </g>
        );
      })}
    </svg>
  );
}

function BehaviorChoiceScene() {
  return (
    <svg
      data-testid="behavior-choice-preview"
      viewBox="0 0 470 230"
      role="img"
      aria-label="שתי אפשרויות חזותיות שוות לבחירה"
      className="h-auto w-full max-w-xl"
    >
      <rect x="28" y="22" width="190" height="128" rx="20" fill="white" stroke="#334155" strokeWidth="4" />
      <rect x="252" y="22" width="190" height="128" rx="20" fill="white" stroke="#334155" strokeWidth="4" />
      <circle cx="123" cy="86" r="24" fill="none" stroke="#94a3b8" strokeWidth="3" />
      <circle cx="347" cy="86" r="24" fill="none" stroke="#94a3b8" strokeWidth="3" />
      <path d="M55 190 H415" fill="none" stroke="#64748b" strokeWidth="3" strokeDasharray="8 10" />
    </svg>
  );
}

function BehaviorSequenceScene({
  difficulty,
}: {
  difficulty: VisualWorksheetData["difficulty"];
}) {
  const count = difficulty === "easy" ? 2 : difficulty === "medium" ? 3 : 4;
  return (
    <svg
      data-testid="behavior-sequence-preview"
      viewBox="0 0 470 230"
      role="img"
      aria-label={`${count} כרטיסים לרצף חזותי קצר`}
      className="h-auto w-full max-w-xl"
    >
      {Array.from({ length: count }, (_, index) => {
        const width = count === 4 ? 82 : 112;
        const gap = count === 4 ? 30 : 40;
        const total = count * width + (count - 1) * gap;
        const start = (470 - total) / 2;
        const x = start + index * (width + gap);
        return (
          <g key={index}>
            <rect x={x} y="28" width={width} height="105" rx="14" fill="white" stroke="#334155" strokeWidth="3" />
            <rect x={x + 7} y="160" width={width - 14} height="44" rx="10" fill="white" stroke="#64748b" strokeWidth="2" strokeDasharray="6 5" />
            {index < count - 1 && (
              <path d={`M${x + width + 5} 80 h${gap - 10} m-10 -8 l10 8 l-10 8`} fill="none" stroke="#64748b" strokeWidth="3" />
            )}
          </g>
        );
      })}
    </svg>
  );
}

function SpecialEducationSequenceScene({
  difficulty,
}: {
  difficulty: VisualWorksheetData["difficulty"];
}) {
  const count = difficulty === "easy" ? 2 : difficulty === "medium" ? 3 : 4;
  return (
    <svg
      data-testid="special-education-sequence-preview"
      viewBox="0 0 470 230"
      role="img"
      aria-label={`${count} כרטיסים לפירוק משימה לרצף צעדים`}
      className="h-auto w-full max-w-xl"
    >
      {Array.from({ length: count }, (_, index) => {
        const width = count === 4 ? 82 : 112;
        const gap = count === 4 ? 30 : 40;
        const total = count * width + (count - 1) * gap;
        const start = (470 - total) / 2;
        const x = start + (count - 1 - index) * (width + gap);
        return (
          <g key={index}>
            <rect x={x} y="28" width={width} height="105" rx="14" fill="white" stroke="#334155" strokeWidth="3" />
            <rect x={x + 7} y="160" width={width - 14} height="44" rx="10" fill="white" stroke="#64748b" strokeWidth="2" strokeDasharray="6 5" />
            {index < count - 1 && (
              <path d={`M${x - 5} 80 h-${gap - 10} m10 -8 l-10 8 l10 8`} fill="none" stroke="#64748b" strokeWidth="3" />
            )}
          </g>
        );
      })}
    </svg>
  );
}

function SpecialEducationSortingScene({
  difficulty,
}: {
  difficulty: VisualWorksheetData["difficulty"];
}) {
  const categories = difficulty === "challenge" ? 3 : 2;
  const items = difficulty === "easy" ? 4 : difficulty === "medium" ? 6 : 8;
  return (
    <svg
      data-testid="special-education-sorting-preview"
      viewBox="0 0 470 300"
      role="img"
      aria-label={`${categories} אזורי מיון וכרטיסי פריטים`}
      className="h-auto w-full max-w-xl"
    >
      {Array.from({ length: categories }, (_, index) => {
        const width = categories === 3 ? 126 : 186;
        const gap = categories === 3 ? 14 : 28;
        const total = categories * width + (categories - 1) * gap;
        const start = (470 - total) / 2;
        const x = start + index * (width + gap);
        return <rect key={index} x={x} y="18" width={width} height="135" rx="16" fill="white" stroke="#334155" strokeWidth="3" />;
      })}
      {Array.from({ length: items }, (_, index) => {
        const columns = 4;
        const width = 88;
        const gap = 20;
        const total = columns * width + (columns - 1) * gap;
        const start = (470 - total) / 2;
        const x = start + (index % columns) * (width + gap);
        const y = 185 + Math.floor(index / columns) * 55;
        return <rect key={index} x={x} y={y} width={width} height="42" rx="10" fill="white" stroke="#64748b" strokeWidth="2" strokeDasharray="6 5" />;
      })}
    </svg>
  );
}

function KindergartenVisualScene({
  templateId,
  difficulty,
}: {
  templateId: string;
  difficulty: VisualWorksheetData["difficulty"];
}) {
  const sequenceCount = difficulty === "easy" ? 2 : 3;
  if (templateId === "kt-choice-board") {
    return (
      <svg
        data-testid="kindergarten-choice-board-preview"
        viewBox="0 0 470 260"
        role="img"
        aria-label="שתי אפשרויות ריקות לבחירה ואזור בקשת עזרה"
        className="h-auto w-full max-w-xl"
      >
        <rect x="42" y="24" width="174" height="150" rx="18" fill="white" stroke="#334155" strokeWidth="4" />
        <rect x="254" y="24" width="174" height="150" rx="18" fill="white" stroke="#334155" strokeWidth="4" />
        <rect x="172" y="198" width="126" height="42" rx="12" fill="white" stroke="#64748b" strokeWidth="3" strokeDasharray="7 6" />
      </svg>
    );
  }

  if (templateId === "kt-turn-taking") {
    const turns = difficulty === "easy" ? 3 : difficulty === "medium" ? 4 : 5;
    return (
      <svg
        data-testid="kindergarten-turn-taking-preview"
        viewBox="0 0 470 260"
        role="img"
        aria-label="סימני תור שווים למשחק משותף"
        className="h-auto w-full max-w-xl"
      >
        <rect x="28" y="28" width="198" height="142" rx="18" fill="white" stroke="#334155" strokeWidth="4" />
        <rect x="244" y="28" width="198" height="142" rx="18" fill="white" stroke="#334155" strokeWidth="4" />
        <path d="M235 188v34" stroke="#94a3b8" strokeWidth="3" strokeDasharray="6 6" />
        {Array.from({ length: turns }, (_, index) => (
          <circle
            key={index}
            cx={125 + index * (220 / Math.max(1, turns - 1))}
            cy="224"
            r="13"
            fill="white"
            stroke={index % 2 ? "#64748b" : "#334155"}
            strokeWidth="4"
          />
        ))}
      </svg>
    );
  }

  const count = templateId === "kt-transition-board" ? 2 : sequenceCount;
  return (
    <svg
      data-testid={
        templateId === "kt-transition-board"
          ? "kindergarten-transition-board-preview"
          : templateId === "kt-personal-routine"
            ? "kindergarten-personal-routine-preview"
            : "kindergarten-activity-steps-preview"
      }
      viewBox="0 0 470 250"
      role="img"
      aria-label={`${count} כרטיסי תמונה ריקים לרצף חזותי`}
      className="h-auto w-full max-w-xl"
    >
      {Array.from({ length: count }, (_, index) => {
        const width = count === 2 ? 158 : 126;
        const gap = count === 2 ? 60 : 24;
        const total = count * width + (count - 1) * gap;
        const start = (470 - total) / 2;
        const x = start + (count - 1 - index) * (width + gap);
        return (
          <g key={index}>
            <rect x={x} y="42" width={width} height="142" rx="18" fill="white" stroke="#334155" strokeWidth="4" />
            <rect x={x + 16} y="198" width={width - 32} height="32" rx="10" fill="white" stroke="#64748b" strokeWidth="2" strokeDasharray="6 5" />
            {index < count - 1 && (
              <path d={`M${x - 8} 112h-${gap - 16}m12 -10l-12 10 12 10`} fill="none" stroke="#64748b" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function VisualWorksheetCanvas({
  visual,
  title,
  instructions,
  professionKey,
}: {
  visual: VisualWorksheetData;
  title?: string;
  instructions?: string;
  professionKey?: WorksheetProfessionKey;
}) {
  const template = VISUAL_WORKSHEET_TEMPLATES.find((item) => item.templateId === visual.templateId);
  if (!template || template.activityType !== visual.activityType) return null;
  const resolvedProfessionKey = professionKey || template.professionKey;
  return (
    <section className="visual-worksheet border-2 border-slate-300 bg-white p-4 sm:p-6 [print-color-adjust:exact] print:border-0 print:p-0" dir="rtl" data-testid="visual-worksheet" data-template-id={visual.templateId}>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-2 border-b-2 border-slate-300 pb-3">
        <div>
          <p className="text-xs font-bold text-slate-500">{ACTIVITY_TYPE_LABELS[visual.activityType]} · {visual.skill}</p>
          <h2 className="text-xl font-black text-slate-900">{title || template.title}</h2>
        </div>
        <p className="text-xs text-slate-500">{DIFFICULTY_LABELS[visual.difficulty]} · גיל {visual.ageRange}</p>
      </div>
      <p className="mb-5 whitespace-pre-wrap text-sm font-semibold leading-relaxed text-slate-800">{instructions ?? template.instructions}</p>
      <div className="flex min-h-48 justify-center py-3">
        {visual.activityType === "coloring" && (
          resolvedProfessionKey === "emotional_therapy" && visual.templateId === "coloring-garden"
            ? <EmotionalCreativeScene difficulty={visual.difficulty} />
            : <ColoringScene templateId={visual.templateId} difficulty={visual.difficulty} />
        )}
        {visual.activityType === "cut-paste" && (
          resolvedProfessionKey === "special_education" && visual.templateId === "cut-paste-pattern"
            ? <SpecialEducationSequenceScene difficulty={visual.difficulty} />
            : resolvedProfessionKey === "behavior_analysis" && visual.templateId === "cut-paste-pattern"
            ? <BehaviorSequenceScene difficulty={visual.difficulty} />
            : <CutPasteScene templateId={visual.templateId} difficulty={visual.difficulty} />
        )}
        {visual.activityType === "maze" && <MazeScene difficulty={visual.difficulty} />}
        {visual.activityType === "matching" && (
          resolvedProfessionKey === "special_education" && visual.templateId === "matching-objects"
            ? <SpecialEducationSortingScene difficulty={visual.difficulty} />
            : resolvedProfessionKey === "behavior_analysis" && visual.templateId === "matching-shapes"
            ? <BehaviorChoiceScene />
            : <MatchingScene templateId={visual.templateId} difficulty={visual.difficulty} />
        )}
        {visual.activityType === "tracing" && (
          resolvedProfessionKey === "physical_therapy"
            ? <PhysicalTherapyTrackingScene difficulty={visual.difficulty} />
            : <TracingScene templateId={visual.templateId} difficulty={visual.difficulty} />
        )}
        {visual.activityType === "visual-sequence" &&
          resolvedProfessionKey === "kindergarten_teacher" && (
            <KindergartenVisualScene templateId={visual.templateId} difficulty={visual.difficulty} />
          )}
        {visual.activityType === "choice-board" &&
          resolvedProfessionKey === "kindergarten_teacher" && (
            <KindergartenVisualScene templateId={visual.templateId} difficulty={visual.difficulty} />
          )}
        {visual.activityType === "turn-taking" &&
          resolvedProfessionKey === "kindergarten_teacher" && (
            <KindergartenVisualScene templateId={visual.templateId} difficulty={visual.difficulty} />
          )}
      </div>
      <div className="mt-4 border-t border-dashed border-slate-300 pt-3">
        <p className="mb-2 text-xs font-bold text-slate-600">אפשר לכתוב או לצייר כאן:</p>
        <div className="h-12 border-b-2 border-dashed border-slate-300" />
      </div>
      {resolvedProfessionKey === "kindergarten_teacher" && (
        <p
          className="mt-3 rounded-md bg-slate-50 px-3 py-2 text-center text-xs leading-relaxed text-slate-600"
          data-testid="kindergarten-worksheet-scope"
        >
          עזר חזותי בלבד: אינו מחליף שגרות גן בפועל, תיווך מבוגר, תרגול ישיר, השגחה או התערבות מותאמת. הגננת בוחרת ובודקת את הסמלים והצעדים.
        </p>
      )}
      <ClinicalWorkDisclaimer className="mt-3 border-0 bg-slate-50 px-2 text-center" />
      <p className="mt-3 text-center text-[10px] text-slate-400">{template.source} · {template.license}</p>
    </section>
  );
}

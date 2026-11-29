import type { WorksheetDifficulty } from "./types";

export type TracingWorksheetTrack = {
  path: string;
  centerY: number;
  maxDeviation: number;
};

export function getTracingWorksheetTracks(
  difficulty: WorksheetDifficulty,
): readonly TracingWorksheetTrack[] {
  const amplitude = difficulty === "easy" ? 42 : difficulty === "medium" ? 50 : 58;
  return [190, 520, 850].map((centerY, index) => {
    const firstBend = index === 1 ? -amplitude : amplitude;
    const secondBend = -firstBend;
    return {
      centerY,
      maxDeviation: amplitude,
      path: [
        `M 117 ${centerY}`,
        `C 225 ${centerY + firstBend} 335 ${centerY + firstBend} 443 ${centerY}`,
        `S 659 ${centerY + secondBend} 767 ${centerY}`,
        `S 983 ${centerY + firstBend} 1091 ${centerY}`,
        `S 1307 ${centerY + secondBend} 1415 ${centerY}`,
        `S 1510 ${centerY + firstBend} 1531 ${centerY}`,
      ].join(" "),
    };
  });
}

function starPoints(centerX: number, centerY: number): string {
  return Array.from({ length: 10 }, (_, index) => {
    const angle = -Math.PI / 2 + index * Math.PI / 5;
    const radius = index % 2 === 0 ? 44 : 19;
    return `${Math.round(centerX + Math.cos(angle) * radius)},${Math.round(centerY + Math.sin(angle) * radius)}`;
  }).join(" ");
}

/**
 * Shared, static artwork for both the browser worksheet and the DOCX renderer.
 * Only the two known tracing templates are accepted; no user-provided SVG is interpolated.
 */
export function buildTracingWorksheetArtwork(
  templateId: string,
  difficulty: WorksheetDifficulty,
): string {
  if (templateId !== "tracing-curves" && templateId !== "tracing-paths") return "";
  const tracks = getTracingWorksheetTracks(difficulty);
  const paths = tracks
    .map(({ path }) =>
      `<path d="${path}" fill="none" stroke="#64748b" stroke-width="8" stroke-dasharray="18 22" stroke-linecap="round"/>`,
    )
    .join("");
  const starts = tracks
    .map(({ centerY }) =>
      `<circle cx="75" cy="${centerY}" r="42" fill="#ffffff" stroke="#334155" stroke-width="8"/>`,
    )
    .join("");
  const finishes = tracks
    .map(({ centerY }) =>
      `<polygon points="${starPoints(1575, centerY)}" fill="#ffffff" stroke="#334155" stroke-width="8" stroke-linejoin="round"/>`,
    )
    .join("");
  return `<g>${paths}${starts}${finishes}</g>`;
}

import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  PageBreak,
  Packer,
  Paragraph,
  TextRun,
  convertMillimetersToTwip,
} from "docx";
import JSZip from "jszip";
import { Resvg } from "@resvg/resvg-js";
import {
  VISUAL_WORKSHEET_CATALOG,
  type SafeVisualWorksheet,
} from "./visual-worksheets";
import type { WorksheetImageSpec } from "@workspace/stepup-catalog/worksheet-professions";

const PAGE_WIDTH = convertMillimetersToTwip(210);
const PAGE_HEIGHT = convertMillimetersToTwip(297);
const ART_WIDTH_PX = 1650;
const ART_HEIGHT_PX = 1060;
const DOCX_ART_WIDTH = 545;
const DOCX_ART_HEIGHT = Math.round(DOCX_ART_WIDTH * ART_HEIGHT_PX / ART_WIDTH_PX);
const MAX_WORKSHEET_INSTRUCTIONS_LENGTH = 500;

export type StandaloneWorksheetDocxData = {
  worksheet: SafeVisualWorksheet;
  templateTitle?: string;
  skill?: string;
  instructions?: string;
  goalDescription?: string;
  professionLabel?: string;
  interestLabel?: string;
  demonstration?: boolean;
  demonstrationPrompts?: string[];
  visualSpec?: WorksheetImageSpec;
};

export type SessionPreparationDocxGuide = {
  professionLabel: string;
  ageBand: string;
  goalDescription: string;
  goalOrigin: "approved_goal" | "profession_library";
  activityName: string;
  points: string[];
  materials: string[];
  childNameToRedact?: string;
};

export type SessionPreparationDocxData = {
  guide: SessionPreparationDocxGuide;
  worksheet?: StandaloneWorksheetDocxData;
};

export function sanitizeWorksheetInstructions(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069<>]/g, "")
    .replace(/[\t ]+/g, " ")
    .trim()
    .slice(0, MAX_WORKSHEET_INSTRUCTIONS_LENGTH);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function sanitizePreparationText(value: string, childName?: string): string {
  let safe = sanitizeWorksheetInstructions(value);
  const name = childName?.trim();
  if (name && name.length > 1) {
    safe = safe.replace(new RegExp(escapeRegExp(name), "giu"), "הילד/ה");
  }
  return safe
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/giu, "[פרט הוסר]")
    .replace(/\b(?:\+?\d[\d\s().-]{7,}\d)\b/g, "[פרט הוסר]")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/giu, "[פרט הוסר]")
    .slice(0, MAX_WORKSHEET_INSTRUCTIONS_LENGTH);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function svgRoot(content: string, imageSpec?: WorksheetImageSpec): string {
  const description = imageSpec
    ? `<title>${escapeXml(imageSpec.altDescription)}</title><desc>${escapeXml(imageSpec.prompt)}</desc>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ART_WIDTH_PX}" height="${ART_HEIGHT_PX}" viewBox="0 0 ${ART_WIDTH_PX} ${ART_HEIGHT_PX}">${description}<rect width="100%" height="100%" fill="#fff"/><g fill="none" stroke="#172033" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">${content}</g></svg>`;
}

function shapeSvg(name: string, x: number, y: number, size: number): string {
  if (name === "circle") return `<circle cx="${x}" cy="${y}" r="${size / 2}"/>`;
  if (name === "triangle") {
    const half = size / 2;
    return `<path d="M ${x} ${y - half} L ${x + half} ${y + half} L ${x - half} ${y + half} Z"/>`;
  }
  if (name === "square") {
    const half = size / 2;
    return `<rect x="${x - half}" y="${y - half}" width="${size}" height="${size}" rx="8"/>`;
  }
  if (name === "star") {
    const points = Array.from({ length: 10 }, (_, index) => {
      const angle = -Math.PI / 2 + index * Math.PI / 5;
      const radius = index % 2 === 0 ? size / 2 : size / 4.2;
      return `${Math.round(x + Math.cos(angle) * radius)},${Math.round(y + Math.sin(angle) * radius)}`;
    }).join(" ");
    return `<polygon points="${points}"/>`;
  }
  return `<path d="M ${x - size / 2} ${y} C ${x - size / 4} ${y - size / 2}, ${x + size / 4} ${y + size / 2}, ${x + size / 2} ${y}"/>`;
}

function buildColoringArt(templateId: string, difficulty: SafeVisualWorksheet["difficulty"]): string {
  const flowerCount = difficulty === "easy" ? 3 : difficulty === "medium" ? 4 : 5;
  const flowers = Array.from({ length: flowerCount }, (_, index) => {
    const x = 220 + index * (1210 / Math.max(1, flowerCount - 1));
    const y = index % 2 === 0 ? 470 : 535;
    const petals = Array.from({ length: 6 }, (_, petal) => {
      const angle = petal * Math.PI / 3;
      return `<circle cx="${Math.round(x + Math.cos(angle) * 64)}" cy="${Math.round(y + Math.sin(angle) * 64)}" r="39"/>`;
    }).join("");
    return `<g>${petals}<circle cx="${x}" cy="${y}" r="36"/><path d="M ${x} ${y + 94} L ${x} 835 M ${x} 720 q -95 -58 -98 12 q 58 44 98 -12 M ${x} 770 q 92 -58 98 12 q -58 44 -98 -12"/></g>`;
  }).join("");
  const weather = templateId === "coloring-weather"
    ? `<circle cx="1310" cy="205" r="92"/><path d="M 1310 58 v -42 M 1310 394 v -42 M 1163 205 h -42 M 1499 205 h -42 M 1206 101 l -30 -30 M 1444 343 l -30 -30 M 1414 101 l 30 -30 M 1176 343 l 30 -30"/><path d="M 220 290 C 200 220 278 172 332 213 C 370 112 535 130 555 224 C 631 203 686 252 676 306 H 254 C 238 306 224 300 220 290 Z"/>`
    : `<circle cx="1310" cy="205" r="92"/><path d="M 1310 58 v -42 M 1310 394 v -42 M 1163 205 h -42 M 1499 205 h -42 M 1206 101 l -30 -30 M 1444 343 l -30 -30 M 1414 101 l 30 -30 M 1176 343 l 30 -30"/>`;
  return `${weather}${flowers}<path d="M 55 870 Q 820 805 1595 870"/><path d="M 70 925 H 1580"/>`;
}

function buildEmotionalCreativeArt(difficulty: SafeVisualWorksheet["difficulty"]): string {
  const shapeCount = difficulty === "easy" ? 3 : difficulty === "medium" ? 4 : 5;
  const forms = Array.from({ length: shapeCount }, (_, index) => {
    const x = 275 + index * (1100 / Math.max(1, shapeCount - 1));
    const y = index % 2 === 0 ? 430 : 510;
    const radius = 90 + (index % 2) * 12;
    return `<path d="M ${x} ${y - radius} C ${x + radius} ${y - radius}, ${x + radius} ${y + radius}, ${x} ${y + radius} C ${x - radius} ${y + radius}, ${x - radius} ${y - radius}, ${x} ${y - radius} Z"/><circle cx="${x}" cy="${y}" r="${Math.round(radius / 3)}"/>`;
  }).join("");
  return `${forms}<path d="M 120 790 C 440 730 570 850 825 790 S 1210 730 1480 790"/><path d="M 150 880 H 1450"/>`;
}

function buildBehaviorChoiceArt(difficulty: SafeVisualWorksheet["difficulty"]): string {
  const cardWidth = difficulty === "easy" ? 520 : 560;
  const cardHeight = difficulty === "easy" ? 310 : 350;
  const y = 210;
  const left = 220;
  const right = 1650 - left - cardWidth;
  const smallCueY = y + cardHeight + 150;
  return [
    `<rect x="${left}" y="${y}" width="${cardWidth}" height="${cardHeight}" rx="32"/>`,
    `<rect x="${right}" y="${y}" width="${cardWidth}" height="${cardHeight}" rx="32"/>`,
    `<circle cx="${left + cardWidth / 2}" cy="${y + cardHeight / 2}" r="42"/>`,
    `<circle cx="${right + cardWidth / 2}" cy="${y + cardHeight / 2}" r="42"/>`,
    `<path d="M ${left + 44} ${smallCueY} H ${right + cardWidth - 44}" stroke-dasharray="16 22"/>`,
  ].join("");
}

function buildBehaviorSequenceArt(difficulty: SafeVisualWorksheet["difficulty"]): string {
  const count = difficulty === "easy" ? 2 : difficulty === "medium" ? 3 : 4;
  const width = count === 4 ? 300 : 360;
  const gap = count === 4 ? 76 : 110;
  const total = count * width + (count - 1) * gap;
  const startX = Math.round((ART_WIDTH_PX - total) / 2);
  const y = 290;
  const height = 285;
  const cards = Array.from({ length: count }, (_, index) => {
    const x = startX + index * (width + gap);
    const frame = `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="28"/>`;
    const arrow = index === count - 1
      ? ""
      : `<path d="M ${x + width + 15} ${y + height / 2} h ${gap - 30} m -24 -20 l 24 20 l -24 20"/>`;
    return `${frame}${arrow}`;
  }).join("");
  const lowerCards = Array.from({ length: count }, (_, index) => {
    const x = startX + index * (width + gap);
    return `<rect x="${x + 18}" y="710" width="${width - 36}" height="160" rx="22" stroke-dasharray="14 12"/>`;
  }).join("");
  return `${cards}${lowerCards}`;
}

function buildSpecialEducationSequenceArt(difficulty: SafeVisualWorksheet["difficulty"]): string {
  const count = difficulty === "easy" ? 2 : difficulty === "medium" ? 3 : 4;
  const cardWidth = count === 4 ? 300 : 360;
  const gap = count === 4 ? 76 : 110;
  const rowWidth = count * cardWidth + (count - 1) * gap;
  const startX = Math.round((ART_WIDTH_PX - rowWidth) / 2);
  const y = 250;
  const height = 300;
  const sequence = Array.from({ length: count }, (_, index) => {
    const x = startX + (count - 1 - index) * (cardWidth + gap);
    const frame = `<rect x="${x}" y="${y}" width="${cardWidth}" height="${height}" rx="24"/>`;
    const arrow = index === count - 1
      ? ""
      : `<path d="M ${x - 15} ${y + height / 2} h -${gap - 30} m 22 -18 l -22 18 l 22 18"/>`;
    return `${frame}${arrow}`;
  }).join("");
  const helperCards = Array.from({ length: count }, (_, index) => {
    const x = startX + (count - 1 - index) * (cardWidth + gap);
    return `<rect x="${x + 16}" y="690" width="${cardWidth - 32}" height="150" rx="18" stroke-dasharray="12 10"/>`;
  }).join("");
  return `${sequence}${helperCards}`;
}

function buildSpecialEducationSortingArt(difficulty: SafeVisualWorksheet["difficulty"]): string {
  const groupCount = difficulty === "challenge" ? 3 : 2;
  const itemCount = difficulty === "easy" ? 4 : difficulty === "medium" ? 6 : 8;
  const areaWidth = groupCount === 3 ? 400 : 560;
  const gap = groupCount === 3 ? 55 : 90;
  const totalWidth = groupCount * areaWidth + (groupCount - 1) * gap;
  const startX = Math.round((ART_WIDTH_PX - totalWidth) / 2);
  const areas = Array.from({ length: groupCount }, (_, index) => {
    const x = startX + index * (areaWidth + gap);
    return `<rect x="${x}" y="120" width="${areaWidth}" height="360" rx="28"/><path d="M ${x + 35} 205 H ${x + areaWidth - 35}" stroke-dasharray="12 12"/>`;
  }).join("");
  const cardsPerRow = Math.min(itemCount, 4);
  const rows = Math.ceil(itemCount / cardsPerRow);
  const cardWidth = 300;
  const cardGap = 70;
  const rowWidth = cardsPerRow * cardWidth + (cardsPerRow - 1) * cardGap;
  const cardsStart = Math.round((ART_WIDTH_PX - rowWidth) / 2);
  const cards = Array.from({ length: itemCount }, (_, index) => {
    const row = Math.floor(index / cardsPerRow);
    const column = index % cardsPerRow;
    const x = cardsStart + column * (cardWidth + cardGap);
    const y = 585 + row * 170;
    return `<rect x="${x}" y="${y}" width="${cardWidth}" height="140" rx="20" stroke-dasharray="14 12"/>`;
  }).join("");
  return `${areas}${cards}`;
}

function buildKindergartenVisualArt(
  templateId: string,
  difficulty: SafeVisualWorksheet["difficulty"],
): string {
  if (templateId === "kt-choice-board") {
    return [
      `<rect x="150" y="130" width="560" height="520" rx="42"/>`,
      `<rect x="940" y="130" width="560" height="520" rx="42"/>`,
      `<rect x="610" y="760" width="430" height="150" rx="34" stroke-dasharray="18 15"/>`,
    ].join("");
  }
  if (templateId === "kt-turn-taking") {
    const turns = difficulty === "easy" ? 3 : difficulty === "medium" ? 4 : 5;
    const lanes = [
      `<rect x="100" y="115" width="680" height="485" rx="42"/>`,
      `<rect x="870" y="115" width="680" height="485" rx="42"/>`,
      `<path d="M 825 650 V 760" stroke-dasharray="14 15"/>`,
    ].join("");
    const tokens = Array.from({ length: turns }, (_, index) => {
      const x = 300 + index * (1050 / Math.max(1, turns - 1));
      return `<circle cx="${x}" cy="845" r="44" stroke="${index % 2 ? "#64748B" : "#172033"}"/>`;
    }).join("");
    return `${lanes}${tokens}`;
  }

  const count = templateId === "kt-transition-board"
    ? 2
    : difficulty === "easy" ? 2 : 3;
  const width = count === 2 ? 570 : 440;
  const gap = count === 2 ? 270 : 115;
  const total = count * width + (count - 1) * gap;
  const start = Math.round((ART_WIDTH_PX - total) / 2);
  return Array.from({ length: count }, (_, index) => {
    const x = start + (count - 1 - index) * (width + gap);
    const arrow = index < count - 1
      ? `<path d="M ${x - 28} 425 h -${gap - 56} m 42 -38 l -42 38 42 38"/>`
      : "";
    return [
      `<rect x="${x}" y="180" width="${width}" height="490" rx="42"/>`,
      `<rect x="${x + 58}" y="735" width="${width - 116}" height="140" rx="30" stroke-dasharray="18 15"/>`,
      arrow,
    ].join("");
  }).join("");
}

function plantStageSvg(stage: number, x: number, y: number): string {
  const ground = `<path d="M ${x - 55} ${y + 38} h 110"/>`;
  if (stage === 0) return `${ground}<ellipse cx="${x}" cy="${y + 20}" rx="20" ry="11"/>`;
  const height = 20 + stage * 18;
  const stem = `<path d="M ${x} ${y + 38} v -${height}"/>`;
  if (stage === 1) return `${ground}${stem}<path d="M ${x} ${y + 16} q -28 -30 -38 -5 q 21 18 38 5 M ${x} ${y + 4} q 28 -30 38 -5 q -21 18 -38 5"/>`;
  if (stage === 2) return `${ground}${stem}<path d="M ${x} ${y + 5} q -30 -35 -43 -8 q 22 22 43 8 M ${x} ${y - 8} q 30 -35 43 -8 q -22 22 -43 8"/>`;
  const petals = Array.from({ length: stage === 3 ? 5 : 7 }, (_, index) => {
    const angle = index * (Math.PI * 2 / (stage === 3 ? 5 : 7));
    return `<circle cx="${Math.round(x + Math.cos(angle) * 28)}" cy="${Math.round(y - height + Math.sin(angle) * 28)}" r="18"/>`;
  }).join("");
  return `${ground}${stem}<path d="M ${x} ${y + 10} q -30 -35 -43 -8 q 22 22 43 8 M ${x} ${y - 2} q 30 -35 43 -8 q -22 22 -43 8"/><g>${petals}<circle cx="${x}" cy="${y - height}" r="17"/></g>`;
}

function buildCutPasteArt(
  difficulty: SafeVisualWorksheet["difficulty"],
  templateId: string,
): string {
  if (templateId === "slp-listening-sequence") {
    const count = difficulty === "easy" ? 3 : difficulty === "medium" ? 4 : 5;
    const cardWidth = 230;
    const gap = (1500 - count * cardWidth) / (count + 1);
    const frames = Array.from({ length: count }, (_, index) => {
      const x = 75 + gap + index * (cardWidth + gap);
      return `<rect x="${x}" y="105" width="${cardWidth}" height="245" rx="20"/>`;
    }).join("");
    const cards = Array.from({ length: count }, (_, index) => {
      const x = 75 + gap + index * (cardWidth + gap);
      return `<rect x="${x}" y="590" width="${cardWidth}" height="245" rx="20" stroke-dasharray="14 12"/>${plantStageSvg(index, x + cardWidth / 2, 745)}`;
    }).join("");
    return `${frames}<path d="M 85 485 H 1565" stroke-dasharray="18 20"/>${cards}`;
  }
  const count = difficulty === "easy" ? 3 : difficulty === "medium" ? 4 : 5;
  const slots = Array.from({ length: count }, (_, index) => {
    const x = 150 + index * (1350 / count);
    const size = 145;
    return `<rect x="${x}" y="210" width="${size}" height="${size}" rx="18" stroke-dasharray="18 14"/><g stroke-dasharray="16 12">${shapeSvg(["circle", "triangle", "square", "star", "wave"][index], x + size / 2, 690, 118)}</g>`;
  }).join("");
  return `<path d="M 75 490 H 1575" stroke-dasharray="18 18"/>${slots}<path d="M 100 850 H 1550"/>`;
}

function buildSlpMatchingArt(
  difficulty: SafeVisualWorksheet["difficulty"],
  templateId: string,
): string {
  const count = difficulty === "easy" ? 3 : difficulty === "medium" ? 4 : 5;
  if (templateId === "slp-speech-sounds") {
    return Array.from({ length: count }, (_, index) => {
      const y = 170 + index * 165;
      const wave = `M 180 ${y} q 30 -50 60 0 t 60 0 t 60 0`;
      const dots = Array.from({ length: index % 3 + 2 }, (_, dot) =>
        `<circle cx="${760 + dot * 48}" cy="${y}" r="12"/>`,
      ).join("");
      return `<rect x="95" y="${y - 62}" width="1460" height="124" rx="20"/><path d="${wave}"/><path d="M 610 ${y} H 710" stroke-dasharray="10 16"/>${dots}<path d="M 930 ${y} H 1060" stroke-dasharray="10 16"/><rect x="1110" y="${y - 42}" width="340" height="84" rx="12"/>`;
    }).join("");
  }
  if (templateId === "slp-vocabulary-network") {
    const nodeCount = difficulty === "easy" ? 4 : difficulty === "medium" ? 6 : 8;
    const center = { x: 825, y: 525 };
    return Array.from({ length: nodeCount }, (_, index) => {
      const angle = (index / nodeCount) * Math.PI * 2 - Math.PI / 2;
      const outer = { x: Math.round(center.x + Math.cos(angle) * 490), y: Math.round(center.y + Math.sin(angle) * 350) };
      const nodeSize = difficulty === "challenge" ? 67 : 78;
      return `<path d="M ${center.x} ${center.y} L ${outer.x} ${outer.y}"/><circle cx="${outer.x}" cy="${outer.y}" r="${nodeSize}"/>`;
    }).join("") + `<rect x="650" y="430" width="350" height="190" rx="24"/>`;
  }
  if (templateId === "slp-dialogue-turns") {
    const turns = difficulty === "easy" ? 3 : difficulty === "medium" ? 4 : 5;
    const tokens = Array.from({ length: turns }, (_, index) => {
      const x = 250 + index * (1150 / Math.max(1, turns - 1));
      const y = index % 2 === 0 ? 720 : 835;
      return `<circle cx="${x}" cy="${y}" r="44"/>`;
    }).join("");
    return `<path d="M 170 140 h 460 a 44 44 0 0 1 44 44 v 164 a 44 44 0 0 1 -44 44 H 360 l -110 78 v -78 h -80 a 44 44 0 0 1 -44 -44 V 184 a 44 44 0 0 1 44 -44 Z"/><path d="M 1010 300 h 450 a 44 44 0 0 1 44 44 v 164 a 44 44 0 0 1 -44 44 h -80 v 78 l -110 -78 h -260 a 44 44 0 0 1 -44 -44 V 344 a 44 44 0 0 1 44 -44 Z"/><path d="M 310 610 H 1340" stroke-dasharray="16 22"/>${tokens}`;
  }
  if (templateId === "slp-aac-choice-board") {
    const columns = difficulty === "challenge" ? 4 : 3;
    const rows = difficulty === "easy" ? 2 : 3;
    const cellWidth = 250;
    const cellHeight = 175;
    const startX = (ART_WIDTH_PX - columns * cellWidth - (columns - 1) * 30) / 2;
    const cells = Array.from({ length: columns * rows }, (_, index) => {
      const x = startX + (index % columns) * (cellWidth + 30);
      const y = 90 + Math.floor(index / columns) * (cellHeight + 24);
      return `<rect x="${x}" y="${y}" width="${cellWidth}" height="${cellHeight}" rx="18"/>`;
    }).join("");
    const messageCells = Array.from({ length: 3 }, (_, index) =>
      `<rect x="${350 + index * 330}" y="785" width="270" height="115" rx="16" stroke-dasharray="12 10"/>`,
    ).join("");
    return `${cells}<path d="M 200 745 H 1450" stroke-dasharray="14 16"/>${messageCells}`;
  }
  return buildMatchingArt(difficulty, "matching-shapes");
}

function buildMatchingArt(
  difficulty: SafeVisualWorksheet["difficulty"],
  templateId: string,
): string {
  if (templateId.startsWith("slp-")) return buildSlpMatchingArt(difficulty, templateId);
  const count = difficulty === "easy" ? 3 : difficulty === "medium" ? 4 : 5;
  const shapes = ["circle", "triangle", "square", "star", "wave"];
  return Array.from({ length: count }, (_, index) => {
    const y = 175 + index * (720 / count);
    const left = shapes[index];
    const right = shapes[(index + 1) % count];
    return `${shapeSvg(left, 360, y, 118)}<path d="M 620 ${y} H 1030" stroke-dasharray="10 18"/><circle cx="1290" cy="${y}" r="66"/>${shapeSvg(right, 1290, y, 100)}`;
  }).join("");
}

function buildTracingArt(difficulty: SafeVisualWorksheet["difficulty"]): string {
  const count = difficulty === "easy" ? 3 : difficulty === "medium" ? 4 : 5;
  return Array.from({ length: count }, (_, index) => {
    const y = 165 + index * (730 / count);
    const amplitude = 34 + (index % 2) * 20;
    return `<circle cx="135" cy="${y}" r="28"/><path d="M 200 ${y} C 330 ${y - amplitude}, 430 ${y + amplitude}, 560 ${y} S 790 ${y - amplitude}, 930 ${y} S 1170 ${y + amplitude}, 1435 ${y}" stroke-dasharray="18 16"/>${shapeSvg("star", 1510, y, 54)}`;
  }).join("");
}

function buildMazeArt(difficulty: SafeVisualWorksheet["difficulty"]): string {
  const columns = difficulty === "easy" ? 5 : difficulty === "medium" ? 7 : 9;
  const rows = difficulty === "easy" ? 4 : difficulty === "medium" ? 5 : 6;
  const left = 120;
  const top = 120;
  const cell = 1380 / columns;
  const visited = new Set<number>([0]);
  const openEdges = new Set<string>();
  const stack = [0];
  const edgeKey = (a: number, b: number) => `${Math.min(a, b)}:${Math.max(a, b)}`;
  while (stack.length) {
    const current = stack[stack.length - 1];
    const row = Math.floor(current / columns);
    const column = current % columns;
    const neighbors = [
      [row, column + 1],
      [row + 1, column],
      [row, column - 1],
      [row - 1, column],
    ]
      .filter(([nextRow, nextColumn]) =>
        nextRow >= 0 && nextRow < rows && nextColumn >= 0 && nextColumn < columns,
      )
      .map(([nextRow, nextColumn]) => nextRow * columns + nextColumn)
      .filter((next) => !visited.has(next));
    if (!neighbors.length) {
      stack.pop();
      continue;
    }
    // Fixed, template-only ordering keeps examples deterministic without
    // introducing any child or goal data into the artwork renderer.
    const next = neighbors[(current + stack.length) % neighbors.length];
    visited.add(next);
    openEdges.add(edgeKey(current, next));
    stack.push(next);
  }
  const finish = rows * columns - 1;
  const paths: string[] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const index = row * columns + column;
      const x = left + column * cell;
      const y = top + row * cell;
      const hasUp = row > 0 && openEdges.has(edgeKey(index, index - columns));
      const hasLeft = column > 0 && openEdges.has(edgeKey(index, index - 1));
      if (row === 0 || !hasUp) paths.push(`M ${x} ${y} h ${cell}`);
      if (column === 0 || !hasLeft) {
        const isEntry = index === 0;
        if (isEntry) {
          paths.push(`M ${x} ${y} v ${cell * 0.34}`);
          paths.push(`M ${x} ${y + cell * 0.66} v ${cell * 0.34}`);
        } else {
          paths.push(`M ${x} ${y} v ${cell}`);
        }
      }
      if (column === columns - 1) {
        const isExit = index === finish;
        if (isExit) {
          paths.push(`M ${x + cell} ${y} v ${cell * 0.34}`);
          paths.push(`M ${x + cell} ${y + cell * 0.66} v ${cell * 0.34}`);
        } else {
          paths.push(`M ${x + cell} ${y} v ${cell}`);
        }
      }
      if (row === rows - 1) paths.push(`M ${x} ${y + cell} h ${cell}`);
    }
  }
  const startCenter = { x: left + cell / 2, y: top + cell / 2 };
  const finishCenter = {
    x: left + (columns - 0.5) * cell,
    y: top + (rows - 0.5) * cell,
  };
  const beeX = left - 34;
  const flowerX = left + columns * cell + 34;
  const beeY = startCenter.y;
  const flowerY = finishCenter.y;
  const bee = `<g><ellipse cx="${beeX}" cy="${beeY}" rx="31" ry="19"/><ellipse cx="${beeX - 7}" cy="${beeY - 24}" rx="16" ry="11"/><ellipse cx="${beeX + 16}" cy="${beeY - 24}" rx="16" ry="11"/><path d="M ${beeX - 8} ${beeY - 17} v 34 M ${beeX + 9} ${beeY - 17} v 34 M ${beeX - 8} ${beeY - 20} l -9 -17 M ${beeX + 8} ${beeY - 20} l 9 -17"/></g>`;
  const flowerPetals = Array.from({ length: 6 }, (_, index) => {
    const angle = index * Math.PI / 3;
    return `<circle cx="${Math.round(flowerX + Math.cos(angle) * 30)}" cy="${Math.round(flowerY + Math.sin(angle) * 30)}" r="18"/>`;
  }).join("");
  return `${paths.map((path) => `<path d="${path}"/>`).join("")}<circle cx="${startCenter.x}" cy="${startCenter.y}" r="30"/>${bee}<g>${flowerPetals}<circle cx="${flowerX}" cy="${flowerY}" r="18"/><path d="M ${flowerX} ${flowerY + 48} v 54 m 0 -30 l -30 -16 m 30 23 l 28 -16"/></g>`;
}

export function renderWorksheetArtworkSvg(
  worksheet: Pick<SafeVisualWorksheet, "templateId" | "difficulty">,
  imageSpec?: WorksheetImageSpec,
): string {
  const template = VISUAL_WORKSHEET_CATALOG[worksheet.templateId];
  if (!template) throw new Error("תבנית דף העבודה אינה זמינה");

  let artwork = "";
  if (
    imageSpec?.professionKey === "emotional_therapy" &&
    worksheet.templateId === "coloring-garden"
  ) {
    artwork = buildEmotionalCreativeArt(worksheet.difficulty);
  }
  if (
    imageSpec?.professionKey === "physical_therapy" &&
    (worksheet.templateId === "tracing-curves" || worksheet.templateId === "tracing-paths")
  ) {
    const rows = worksheet.difficulty === "easy" ? 2 : worksheet.difficulty === "medium" ? 3 : 4;
    const paths = Array.from({ length: rows }, (_, index) => {
      const y = 205 + index * 205;
      const offset = index % 2 === 0 ? 0 : 70;
      return `<circle cx="155" cy="${y}" r="24"/><path d="M 195 ${y} C ${370 + offset} ${y - 75}, ${510 + offset} ${y + 75}, 760 ${y} S ${1120 - offset} ${y - 75}, 1425 ${y}" stroke-dasharray="18 15"/><circle cx="1500" cy="${y}" r="24"/>`;
    }).join("");
    artwork = `<path d="M 825 95 V 935" stroke="#CBD5E1" stroke-dasharray="12 18"/>${paths}`;
  }
  if (imageSpec?.professionKey === "behavior_analysis" && worksheet.templateId === "matching-shapes") {
    artwork = buildBehaviorChoiceArt(worksheet.difficulty);
  }
  if (
    imageSpec?.professionKey === "behavior_analysis" &&
    worksheet.templateId === "cut-paste-pattern"
  ) {
    artwork = buildBehaviorSequenceArt(worksheet.difficulty);
  }
  if (imageSpec?.professionKey === "special_education" && worksheet.templateId === "cut-paste-pattern") {
    artwork = buildSpecialEducationSequenceArt(worksheet.difficulty);
  }
  if (
    imageSpec?.professionKey === "special_education" &&
    worksheet.templateId === "matching-objects"
  ) {
    artwork = buildSpecialEducationSortingArt(worksheet.difficulty);
  }
  if (
    imageSpec?.professionKey === "kindergarten_teacher" &&
    worksheet.templateId.startsWith("kt-")
  ) {
    artwork = buildKindergartenVisualArt(worksheet.templateId, worksheet.difficulty);
  }
  if (!artwork) {
    switch (template.activityType) {
      case "coloring":
        artwork = buildColoringArt(worksheet.templateId, worksheet.difficulty);
        break;
      case "cut-paste":
        artwork = buildCutPasteArt(worksheet.difficulty, worksheet.templateId);
        break;
      case "maze":
        artwork = buildMazeArt(worksheet.difficulty);
        break;
      case "matching":
        artwork = buildMatchingArt(worksheet.difficulty, worksheet.templateId);
        break;
      case "tracing":
        artwork = buildTracingArt(worksheet.difficulty);
        break;
      case "visual-sequence":
      case "choice-board":
      case "turn-taking":
        throw new Error("תבנית חזותית לגננת דורשת מפרט מקצועי");
    }
  }
  return svgRoot(artwork, imageSpec);
}

function paragraph(text: string, options: { bold?: boolean; size?: number; color?: string } = {}) {
  return new Paragraph({
    bidirectional: true,
    alignment: AlignmentType.RIGHT,
    spacing: { after: 180 },
    children: [
      new TextRun({
        text,
        rightToLeft: true,
        language: { value: "he-IL", eastAsia: "he-IL", bidirectional: "he-IL" },
        bold: options.bold,
        size: options.size ?? 24,
        color: options.color,
      }),
    ],
  });
}

export async function createStandaloneWorksheetDocx(
  data: StandaloneWorksheetDocxData,
): Promise<Buffer> {
  const template = VISUAL_WORKSHEET_CATALOG[data.worksheet.templateId];
  if (!template) throw new Error("תבנית דף העבודה אינה זמינה");
  const templateTitle = data.templateTitle?.trim().slice(0, 100) || template.title;
  const skill = data.skill?.trim().slice(0, 120) || template.skill;

  const svg = renderWorksheetArtworkSvg(data.worksheet, data.visualSpec);
  const png = new Resvg(svg, {
    fitTo: { mode: "width", value: ART_WIDTH_PX * 2 },
    background: "#ffffff",
  }).render().asPng();
  const profession = data.professionLabel?.trim().slice(0, 80);
  const instructions = sanitizeWorksheetInstructions(data.instructions ?? template.instructions);
  const goalDescription = data.goalDescription?.trim().slice(0, 300);
  const interestLabel = data.interestLabel
    ?.replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
  const demonstrationPrompts = data.demonstration
    ? (data.demonstrationPrompts || [])
      .slice(0, 8)
      .map((prompt) => prompt.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200))
      .filter(Boolean)
    : [];
  const children: Paragraph[] = [
    paragraph("דף עבודה חזותי", { bold: true, size: 34, color: "17345C" }),
    paragraph(templateTitle, { bold: true, size: 30 }),
  ];
  if (data.demonstration) {
    children.push(paragraph("דוגמה סינתטית להמחשה בלבד — אינה מתייחסת לילד/ה אמיתי/ת.", {
      bold: true,
      size: 20,
      color: "475569",
    }));
  }
  if (instructions) children.push(paragraph(instructions, { size: 24 }));
  if (data.visualSpec?.professionKey === "physical_therapy") {
    children.push(paragraph(
      "הבהרה: זהו תרגול חזותי משלים בלבד. הוא אינו מחליף הליכה, מדרגות, שיווי משקל או נשיאת משקל בפועל; יש לפעול לפי תוכנית הפיזיותרפיסט/ית.",
      { size: 18, color: "475569" },
    ));
  }
  if (data.visualSpec?.professionKey === "emotional_therapy") {
    children.push(paragraph(
      "הבהרה: זו פעילות יצירה תומכת בלבד ואינה תחליף לתהליך טיפולי או להתערבות רגשית מובנית. אין תשובה נכונה או לא נכונה; אפשר לבחור, לשנות, לעצור או להשאיר חלקים ריקים.",
      { size: 18, color: "475569" },
    ));
  }
  if (data.visualSpec?.professionKey === "behavior_analysis") {
    children.push(paragraph(
      "הבהרה: זהו כלי חזותי לבחירה או לרצף צעדים בלבד. הוא אינו מחליף הערכה תפקודית, איסוף נתונים או תוכנית התערבות אישית; אין להשתמש בו כטבלת חיזוק או לאכיפת היענות. אפשר לבקש עזרה או הפסקה.",
      { size: 18, color: "475569" },
    ));
  }
  if (data.visualSpec?.professionKey === "special_education") {
    children.push(paragraph(
      "הבהרה: זהו מארגן חזותי תומך בלבד ואינו מחליף הוראה מותאמת אישית או הערכה לימודית. יש להתאים את הסמלים, ההנחיות והקושי לחומר הלימוד ולתוכנית של התלמיד/ה; הדף אינו בודק שליטה בקריאה, בכתיבה או בחשבון.",
      { size: 18, color: "475569" },
    ));
  }
  if (data.visualSpec?.professionKey === "kindergarten_teacher") {
    children.push(paragraph(
      "הבהרה: זהו עזר חזותי בלבד ואינו מחליף שגרות גן בפועל, תיווך מבוגר, תרגול ישיר או התערבות מותאמת. הגננת בוחרת ובודקת את הסמלים והצעדים; יש להשגיח בפעילות ולפעול לפי כללי הבטיחות של המסגרת.",
      { size: 18, color: "475569" },
    ));
  }
  if (
    data.visualSpec?.professionKey === "behavior_analysis" ||
    data.visualSpec?.professionKey === "kindergarten_teacher"
  ) {
    children.push(paragraph(`מיומנות: ${skill}`, { size: 20, color: "475569" }));
  } else if (profession) {
    children.push(paragraph(`מיומנות מקצועית: ${profession}`, { size: 20, color: "475569" }));
  }
  if (goalDescription) children.push(paragraph(`מטרה מקושרת: ${goalDescription}`, { size: 20, color: "475569" }));
  if (interestLabel) {
    children.push(paragraph(`אפשר לשלב בתרגול נושא עניין: ${interestLabel}`, {
      size: 20,
      color: "475569",
    }));
  }
  if (demonstrationPrompts.length) {
    children.push(paragraph("אתגר שפתי סינתטי לדוגמה", { bold: true, size: 22, color: "17345C" }));
    for (const prompt of demonstrationPrompts) {
      children.push(paragraph(`${prompt}  —  ______________________________`, { size: 19 }));
    }
  }
  children.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 120, after: 200 },
    children: [
      new ImageRun({
        type: "svg",
        data: Buffer.from(svg, "utf8"),
        fallback: { type: "png", data: Buffer.from(png) },
        transformation: { width: DOCX_ART_WIDTH, height: DOCX_ART_HEIGHT },
        altText: {
          name: templateTitle,
          title: templateTitle,
          description: data.visualSpec?.altDescription || "איור פעילות שחור־לבן להדפסה",
        },
      }),
    ],
  }));
  children.push(
    paragraph("שם: ____________________     תאריך: ____________________", { size: 20 }),
    new Paragraph({
      border: {
        top: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
      },
      spacing: { before: 220, after: 120 },
      children: [],
    }),
    paragraph("מקום לעבודה, לציור או לתשובה:", { bold: true, size: 20 }),
    ...Array.from({ length: 3 }, () => new Paragraph({
      border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" } },
      spacing: { after: 500 },
      children: [],
    })),
    paragraph("נוצרה תבנית עבודה חזותית מקורית של STEPUP. יש להתאים את רמת התיווך לפי שיקול דעת איש המקצוע.", { size: 16, color: "64748B" }),
  );

  const document = new Document({
    creator: "STEPUP",
    title: templateTitle,
    description: "דף עבודה חזותי טיפולי להדפסה",
    styles: {
      default: {
        document: {
          paragraph: { alignment: AlignmentType.RIGHT },
          run: {
            rightToLeft: true,
            language: { value: "he-IL", eastAsia: "he-IL", bidirectional: "he-IL" },
          },
        },
      },
    },
    sections: [{
      properties: {
        page: {
          size: { width: PAGE_WIDTH, height: PAGE_HEIGHT },
          margin: {
            top: convertMillimetersToTwip(14),
            right: convertMillimetersToTwip(18),
            bottom: convertMillimetersToTwip(14),
            left: convertMillimetersToTwip(18),
          },
        },
      },
      children,
    }],
  });
  const packed = await Packer.toBuffer(document);
  const archive = await JSZip.loadAsync(packed);
  const documentXmlFile = archive.file("word/document.xml");
  if (!documentXmlFile) throw new Error("מבנה מסמך ה-DOCX אינו תקין");

  const documentXml = await documentXmlFile.async("string");
  let sectionCount = 0;
  const rtlDocumentXml = documentXml.replace(
    /<w:sectPr\b([^>]*)>([\s\S]*?)<\/w:sectPr>/g,
    (sectionProperties, attributes: string, content: string) => {
      sectionCount += 1;
      if (/<w:bidi(?:\s|\/|>)/.test(content)) return sectionProperties;
      const documentGridIndex = content.search(/<w:docGrid\b/);
      const insertionPoint = documentGridIndex === -1 ? content.length : documentGridIndex;
      return `<w:sectPr${attributes}>${content.slice(0, insertionPoint)}<w:bidi w:val="1"/>${content.slice(insertionPoint)}</w:sectPr>`;
    },
  );
  if (sectionCount === 0) throw new Error("לא נמצאו מאפייני מקטע במסמך ה-DOCX");

  archive.file("word/document.xml", rtlDocumentXml);
  return archive.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

async function createSessionPreparationDocxLegacy(
  data: SessionPreparationDocxData,
): Promise<Buffer> {
  const guide = data.guide;
  const safeName = guide.childNameToRedact;
  const profession = sanitizePreparationText(guide.professionLabel, safeName);
  const ageBand = sanitizePreparationText(guide.ageBand, safeName);
  const goal = sanitizePreparationText(guide.goalDescription, safeName);
  const activity = sanitizePreparationText(guide.activityName, safeName);
  const points = guide.points
    .slice(0, 5)
    .map((point) => sanitizePreparationText(point, safeName))
    .filter(Boolean);
  const materials = guide.materials
    .slice(0, 8)
    .map((material) => sanitizePreparationText(material, safeName))
    .filter(Boolean);
  const worksheet = data.worksheet;
  const worksheetDoc = worksheet
    ? await createStandaloneWorksheetDocx(worksheet)
    : null;
  const worksheetArchive = worksheetDoc ? await JSZip.loadAsync(worksheetDoc) : null;
  const worksheetXml = worksheetArchive?.file("word/document.xml");
  const worksheetDocument = worksheetXml ? await worksheetXml.async("string") : "";
  const worksheetBody = worksheetDocument.match(/<w:body\b[^>]*>([\s\S]*?)<w:sectPr\b/);
  if (worksheet && (!worksheetArchive || !worksheetBody)) {
    throw new Error("לא ניתן לצרף את דף העבודה למסמך ההכנה");
  }

  const children: Paragraph[] = [
    paragraph("הכנה ממוקדת למפגש הבא", { bold: true, size: 34, color: "17345C" }),
    paragraph("הנחיות למטפלת/לגננת — לשימוש מקצועי", { bold: true, size: 24 }),
    paragraph(`מקצוע: ${profession} · טווח גיל: ${ageBand}`, { size: 20, color: "475569" }),
    paragraph("מיקוד אחד", { bold: true, size: 24, color: "17345C" }),
    paragraph(goal, { size: 22 }),
    paragraph(
      guide.goalOrigin === "approved_goal"
        ? "המיקוד מבוסס על מטרה מאושרת אחת מהתיק."
        : "זהו מיקוד מוצע מתוך המאגר המקצועי, לא מטרה מאושרת בתל״א; יש לבדוק התאמה לפני השימוש.",
      { size: 18, color: "475569" },
    ),
    paragraph(`פעילות מוצעת: ${activity}`, { bold: true, size: 22 }),
    paragraph("צעדים ותיווך", { bold: true, size: 22, color: "17345C" }),
    ...points.map((point) => paragraph(`• ${point}`, { size: 20 })),
  ];
  if (materials.length) {
    children.push(
      paragraph("חומרים", { bold: true, size: 22, color: "17345C" }),
      paragraph(materials.join(" · "), { size: 20 }),
    );
  }
  if (!worksheet) {
    children.push(
      paragraph(
        "לא נמצאה תבנית חזותית תואמת למקצוע, לגיל ולמיקוד. הקובץ כולל הנחיות בלבד.",
        { bold: true, size: 20, color: "475569" },
      ),
    );
  } else {
    children.push(new Paragraph({ children: [new PageBreak()] }));
    // Reuse the already-rendered, reviewed worksheet and its SVG/PNG fallback.
    // The Word document body is extracted from a generated, trusted DOCX; only
    // its final section properties are omitted because the combined document
    // has one shared A4/RTL section.
    const bodyContent = worksheetBody![1]
      .replace(/<w:sectPr\b[\s\S]*$/, "")
      .replace(/<\/w:body>\s*$/, "");
    const temporaryArchive = new JSZip();
    temporaryArchive.file("word/document.xml", `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${bodyContent}</w:document>`);
    const extractedRelationships = worksheetArchive!.file("word/_rels/document.xml.rels");
    const relationshipXml = extractedRelationships
      ? await extractedRelationships.async("string")
      : "";
    const documentRelationships = relationshipXml.match(/<Relationships\b[^>]*>([\s\S]*?)<\/Relationships>/);
    const relationships = documentRelationships?.[1] || "";
    const worksheetImageRelations = [...relationships.matchAll(/<Relationship\b(?=[^>]*Type="[^"]*\/image")(?=[^>]*Target="([^"]+)")[^>]*\/>/g)];
    const combinedImageTargets: Array<{ source: string; target: string }> = [];
    for (const [index, relationship] of worksheetImageRelations.entries()) {
      const sourceTarget = relationship[1];
      const source = `word/${sourceTarget.replace(/^\.\//, "")}`;
      const bytes = await worksheetArchive!.file(source)?.async("nodebuffer");
      if (!bytes) continue;
      const target = `media/preparation-worksheet-${index + 1}.${sourceTarget.split(".").pop() || "bin"}`;
      temporaryArchive.file(`word/${target}`, bytes);
      combinedImageTargets.push({ source: sourceTarget, target: `../${target}` });
    }
    let documentRelationshipsXml =
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${combinedImageTargets
        .map((item, index) => {
          const relationId = `rId${index + 1}`;
          const relationship = worksheetImageRelations[index]?.[0] || "";
          const type = relationship.match(/Type="([^"]+)"/)?.[1] || "";
          return `<Relationship Id="${relationId}" Type="${type}" Target="${item.target}"/>`;
        })
        .join("")}</Relationships>`;
    const originalRelationIds = [...relationships.matchAll(/<Relationship\b(?=[^>]*Type="[^"]*\/image")(?=[^>]*Id="([^"]+)")[^>]*\/>/g)]
      .map((match) => match[1]);
    let rewrittenBody = bodyContent;
    originalRelationIds.forEach((relationId, index) => {
      rewrittenBody = rewrittenBody.replaceAll(`r:embed="${relationId}"`, `r:embed="rId${index + 1}"`);
    });
    temporaryArchive.file(
      "word/document.xml",
      `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${children.length ? "" : ""}${rewrittenBody}<w:sectPr><w:pgSz w:w="${PAGE_WIDTH}" w:h="${PAGE_HEIGHT}"/><w:pgMar w:top="${convertMillimetersToTwip(14)}" w:right="${convertMillimetersToTwip(18)}" w:bottom="${convertMillimetersToTwip(14)}" w:left="${convertMillimetersToTwip(18)}"/><w:bidi w:val="1"/></w:sectPr></w:body></w:document>`,
    );
    temporaryArchive.file("word/_rels/document.xml.rels", documentRelationshipsXml);
    const contentTypes = worksheetArchive!.file("[Content_Types].xml");
    const contentTypesXml = contentTypes ? await contentTypes.async("string") : "";
    temporaryArchive.file("[Content_Types].xml", contentTypesXml);
    const rels = temporaryArchive.folder("_rels");
    rels?.file(
      ".rels",
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    );
    const styles = worksheetArchive!.file("word/styles.xml");
    if (styles) temporaryArchive.file("word/styles.xml", await styles.async("nodebuffer"));
    const settings = worksheetArchive!.file("word/settings.xml");
    if (settings) temporaryArchive.file("word/settings.xml", await settings.async("nodebuffer"));
    const packageXml = await temporaryArchive.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    const resultArchive = await JSZip.loadAsync(packageXml);
    const resultDocument = await resultArchive.file("word/document.xml")!.async("string");
    const insertedGuide = children
      .map((child) => child instanceof Paragraph ? child : null)
      .filter(Boolean);
    void insertedGuide;
    const guideDocument = new Document({
      creator: "STEPUP",
      title: "הכנה למפגש",
      description: "הכנה מקצועית ודף עבודה חזותי",
      styles: {
        default: {
          document: { paragraph: { alignment: AlignmentType.RIGHT }, run: {
            rightToLeft: true,
            language: { value: "he-IL", eastAsia: "he-IL", bidirectional: "he-IL" },
          } },
        },
      },
      sections: [{
        properties: {
          page: {
            size: { width: PAGE_WIDTH, height: PAGE_HEIGHT },
            margin: { top: convertMillimetersToTwip(14), right: convertMillimetersToTwip(18), bottom: convertMillimetersToTwip(14), left: convertMillimetersToTwip(18) },
          },
        },
        children,
      }],
    });
    const guideOnlyDocx = await Packer.toBuffer(guideDocument);
    const guideArchive = await JSZip.loadAsync(guideOnlyDocx);
    const guideXml = await guideArchive.file("word/document.xml")!.async("string");
    const guideBody = guideXml.match(/<w:body\b[^>]*>([\s\S]*?)<w:sectPr\b/)?.[1] || "";
    const finalXml = resultDocument.replace(
      /<w:body\b[^>]*>[\s\S]*?<w:sectPr\b/,
      `<w:body>${guideBody}${rewrittenBody}<w:sectPr`,
    );
    resultArchive.file("word/document.xml", finalXml);
    const finalRtlXml = finalXml.replace(
      /<w:sectPr\b([^>]*)>([\s\S]*?)<\/w:sectPr>/g,
      (sectionProperties, attributes: string, content: string) =>
        /<w:bidi(?:\s|\/|>)/.test(content)
          ? sectionProperties
          : `<w:sectPr${attributes}>${content}<w:bidi w:val="1"/></w:sectPr>`,
    );
    resultArchive.file("word/document.xml", finalRtlXml);
    documentRelationshipsXml = documentRelationshipsXml;
    return resultArchive.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  }

export async function createSessionPreparationDocx(
  data: SessionPreparationDocxData,
): Promise<Buffer> {
  const guide = data.guide;
  const childName = guide.childNameToRedact;
  const safe = (value: string) => sanitizePreparationText(value, childName);
  const points = guide.points.slice(0, 5).map(safe).filter(Boolean);
  const materials = guide.materials.slice(0, 8).map(safe).filter(Boolean);
  const children: Paragraph[] = [
    paragraph("הכנה ממוקדת למפגש הבא", { bold: true, size: 34, color: "17345C" }),
    paragraph("הנחיות למטפלת/לגננת — לשימוש מקצועי", { bold: true, size: 24 }),
    paragraph(
      `מקצוע: ${safe(guide.professionLabel)} · טווח גיל: ${safe(guide.ageBand)}`,
      { size: 20, color: "475569" },
    ),
    paragraph("מיקוד אחד", { bold: true, size: 24, color: "17345C" }),
    paragraph(safe(guide.goalDescription), { size: 22 }),
    paragraph(
      guide.goalOrigin === "approved_goal"
        ? "המיקוד מבוסס על מטרה מאושרת אחת מהתיק."
        : "זהו מיקוד מוצע מתוך המאגר המקצועי, לא מטרה מאושרת בתל״א; יש לבדוק התאמה לפני השימוש.",
      { size: 18, color: "475569" },
    ),
    paragraph(`פעילות מוצעת: ${safe(guide.activityName)}`, { bold: true, size: 22 }),
    paragraph("צעדים ותיווך", { bold: true, size: 22, color: "17345C" }),
    ...points.map((point) => paragraph(`• ${point}`, { size: 20 })),
  ];
  if (materials.length) {
    children.push(
      paragraph("חומרים", { bold: true, size: 22, color: "17345C" }),
      paragraph(materials.join(" · "), { size: 20 }),
    );
  }
  if (!data.worksheet) {
    children.push(
      paragraph(
        "לא נמצאה תבנית חזותית תואמת למקצוע, לגיל ולמיקוד. הקובץ כולל הנחיות בלבד.",
        { bold: true, size: 20, color: "475569" },
      ),
    );
  }

  const guideDocument = new Document({
    creator: "STEPUP",
    title: "הכנה למפגש",
    description: "הנחיות מקצועיות להכנה למפגש",
    styles: {
      default: {
        document: { paragraph: { alignment: AlignmentType.RIGHT }, run: {
          rightToLeft: true,
          language: { value: "he-IL", eastAsia: "he-IL", bidirectional: "he-IL" },
        } },
      },
    },
    sections: [{
      properties: {
        page: {
          size: { width: PAGE_WIDTH, height: PAGE_HEIGHT },
          margin: {
            top: convertMillimetersToTwip(14),
            right: convertMillimetersToTwip(18),
            bottom: convertMillimetersToTwip(14),
            left: convertMillimetersToTwip(18),
          },
        },
      },
      children,
    }],
  });
  const guideBuffer = await Packer.toBuffer(guideDocument);
  if (!data.worksheet) {
    const guideArchive = await JSZip.loadAsync(guideBuffer);
    const guideXml = await guideArchive.file("word/document.xml")!.async("string");
    const rtlGuideXml = guideXml.replace(
      /<w:sectPr\b([^>]*)>([\s\S]*?)<\/w:sectPr>/g,
      (sectionProperties, attributes: string, content: string) =>
        /<w:bidi(?:\s|\/|>)/.test(content)
          ? sectionProperties
          : `<w:sectPr${attributes}>${content}<w:bidi w:val="1"/></w:sectPr>`,
    );
    guideArchive.file("word/document.xml", rtlGuideXml);
    return guideArchive.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  }

  const worksheetBuffer = await createStandaloneWorksheetDocx({
    ...data.worksheet,
    goalDescription: undefined,
    interestLabel: undefined,
    demonstration: false,
  });
  const worksheetArchive = await JSZip.loadAsync(worksheetBuffer);
  const worksheetXmlFile = worksheetArchive.file("word/document.xml");
  if (!worksheetXmlFile) throw new Error("מבנה דף העבודה אינו תקין");
  const worksheetXml = await worksheetXmlFile.async("string");
  const guideXml = await JSZip.loadAsync(guideBuffer)
    .then((archive) => archive.file("word/document.xml")!.async("string"));
  const guideBody = guideXml.match(/<w:body\b[^>]*>([\s\S]*?)<w:sectPr\b/)?.[1];
  if (!guideBody) throw new Error("מבנה הנחיות ההכנה אינו תקין");
  const combinedXml = worksheetXml.replace(
    /<w:body\b([^>]*)>([\s\S]*?)<w:sectPr\b/,
    (_match, attributes: string, worksheetBody: string) =>
      `<w:body${attributes}>${guideBody}<w:p><w:r><w:br w:type="page"/></w:r></w:p>${worksheetBody}<w:sectPr`,
  );
  worksheetArchive.file("word/document.xml", combinedXml);
  return worksheetArchive.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

  const document = new Document({
    creator: "STEPUP",
    title: "הכנה למפגש",
    description: "הנחיות מקצועיות ודף עבודה חזותי להדפסה",
    styles: {
      default: {
        document: {
          paragraph: { alignment: AlignmentType.RIGHT },
          run: {
            rightToLeft: true,
            language: { value: "he-IL", eastAsia: "he-IL", bidirectional: "he-IL" },
          },
        },
      },
    },
    sections: [{
      properties: {
        page: {
          size: { width: PAGE_WIDTH, height: PAGE_HEIGHT },
          margin: {
            top: convertMillimetersToTwip(14),
            right: convertMillimetersToTwip(18),
            bottom: convertMillimetersToTwip(14),
            left: convertMillimetersToTwip(18),
          },
        },
      },
      children,
    }],
  });
  const packed = await Packer.toBuffer(document);
  const archive = await JSZip.loadAsync(packed);
  const documentXmlFile = archive.file("word/document.xml");
  if (!documentXmlFile) throw new Error("מבנה מסמך ההכנה אינו תקין");
  const documentXml = await documentXmlFile.async("string");
  const rtlDocumentXml = documentXml.replace(
    /<w:sectPr\b([^>]*)>([\s\S]*?)<\/w:sectPr>/g,
    (sectionProperties, attributes: string, content: string) =>
      /<w:bidi(?:\s|\/|>)/.test(content)
        ? sectionProperties
        : `<w:sectPr${attributes}>${content}<w:bidi w:val="1"/></w:sectPr>`,
  );
  archive.file("word/document.xml", rtlDocumentXml);
  return archive.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

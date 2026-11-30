export type Board = "cambridge" | "oxfordaqa" | "pearson";

export interface ExamRow {
  board: Board;
  level: "IG" | "AS" | "A2" | "A" | null;
  levelGroup: "IGCSE" | "A Level";
  syllabusCode: string;
  subject: string;
  optionCode: string;
  componentCode: string;
  componentTitle: string;
  duration: string;
  date: string; // yyyy-mm-dd
  startTime: string; // HH:mm
  session?: string; // Morning | Afternoon | Evening | Window (官方时间表)
  sourcePdf: string;
}

export interface MetaData {
  generatedAt: string;
  season: Partial<Record<Board, string>>;
  sources: Partial<Record<Board, { page: string; pdf: string }>>;
  stale?: Partial<Record<Board, boolean>>;
}

/** 简历时间线条目（components/cv 与 pages/cv 共用）。 */
export interface TimelineEvent {
  period: string;
  title: string;
  company: string;
  description?: string;
  tags?: string[];
}


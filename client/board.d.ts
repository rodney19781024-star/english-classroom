export const inkColors: Readonly<
  Record<"navy" | "red" | "green" | "purple", string>
>;
type Line = {
  color: keyof typeof inkColors;
  width: number;
  tool?: string;
  text?: string;
  covered?: boolean;
  points: readonly [number, number][];
};
type Background = { kind: "slide" | "figure"; section: number };
type Laser = { id: string; point: [number, number]; remainingMs: number };
type Options = {
  background?: Background;
  slide?: { text: string; large?: boolean; figure?: boolean };
  picture?: string;
  laser?: Laser;
};
export function boardSections(text?: string): string[][];
export function eraseIndex(
  lines: readonly Line[],
  point: [number, number],
): number;
export function laserPoint(svg: SVGSVGElement, laser?: Laser): void;
export function paintFigureInk(
  svg: SVGSVGElement,
  lines: readonly Line[],
  width: number,
  height: number,
): void;
export function paintBoard(
  svg: SVGSVGElement,
  lines: readonly Line[],
  options?: Options,
): void;
export function showBoard(
  slot: HTMLElement,
  board?: {
    revision: string;
    lines: readonly Line[];
    background?: Background;
    page?: number;
  },
  options?: Options,
): void;

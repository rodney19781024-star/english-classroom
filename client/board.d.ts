export const inkColors: Readonly<
  Record<"navy" | "red" | "green" | "purple", string>
>;
type Line = {
  color: keyof typeof inkColors;
  width: number;
  points: readonly [number, number][];
};
export function paintBoard(svg: SVGSVGElement, lines: readonly Line[]): void;
export function showBoard(
  slot: HTMLElement,
  board?: { revision: string; lines: readonly Line[] },
): void;

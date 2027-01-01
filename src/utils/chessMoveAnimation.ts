import type { CSSProperties } from 'react';

export interface ChessMoveAnimation {
  id: number;
  from: string;
  to: string;
}

export type ChessMoveAnimationStyle = CSSProperties & {
  '--chess-move-x': string;
  '--chess-move-y': string;
};

export function getChessMoveAnimationStyle(
  from: string,
  to: string,
  files: string,
): ChessMoveAnimationStyle {
  return {
    '--chess-move-x': `${(files.indexOf(from[0]) - files.indexOf(to[0])) * 100}%`,
    '--chess-move-y': `${(Number(to.slice(1)) - Number(from.slice(1))) * 100}%`,
  };
}

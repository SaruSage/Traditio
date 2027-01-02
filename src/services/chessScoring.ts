export type ChessScoredPiece = 'p' | 'r' | 'n' | 'b' | 'q' | 'k';

const CAPTURE_POINTS: Record<Exclude<ChessScoredPiece, 'k'>, number> = {
  p: 15,
  r: 25,
  n: 35,
  b: 45,
  q: 60,
};

export function calculateChessMoveScore(
  capturedPieces: readonly ChessScoredPiece[],
  gaveCheck: boolean,
  checkmate: boolean,
): number {
  const capturePoints = capturedPieces.reduce(
    (total, piece) => total + (piece === 'k' ? 0 : CAPTURE_POINTS[piece]),
    0,
  );

  return 5 + capturePoints + (gaveCheck ? 20 : 0) + (checkmate ? 120 : 0);
}

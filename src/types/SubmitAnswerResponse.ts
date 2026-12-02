// Acuse al contestar: el resultado llega después, con PlayerResult.
export interface SubmitAnswerResponse {
  alreadyAnswered: boolean;
  // Respondió después de que se acabó el tiempo: 0 puntos.
  timeUp: boolean;
}

// GET /games/:code/me — solo trae datos cuando la pregunta ya se reveló.
export type PlayerResult =
  | { revealed: false }
  | {
      revealed: true;
      score: number;
      answer: { optionIndex: number | null; correct: boolean; points: number } | null;
    };

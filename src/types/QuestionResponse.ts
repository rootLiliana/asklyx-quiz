// Pregunta tal como la ve el jugador. La respuesta correcta y la explicación
// solo llegan cuando ya se reveló (se acabó el tiempo o contestaron todas).
interface StudentQuestionBase {
  id: string;
  text: string;
  options: string[];
  durationSeconds: number;
  // Calculado por el servidor: el cronómetro se sincroniza con él.
  remainingSeconds: number;
}

export type StudentQuestion =
  | (StudentQuestionBase & { revealed: false })
  | (StudentQuestionBase & { revealed: true; correctAnswer: number; explanation: string });

export type QuestionResponse =
  | StudentQuestion
  | { waiting: true }
  | { finished: true };

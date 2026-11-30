"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useParams, useRouter } from "next/navigation";
import { AppLayout } from "@/components/app-layout";
import { MobileSidebarToggle } from "@/components/mobile-sidebar-toggle";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Loader2,
  Send,
  Trophy,
} from "lucide-react";

interface QuizQuestion {
  id: number;
  question: string;
  options: string[];
}

interface Quiz {
  id: number;
  title: string;
  topic: string | null;
  difficulty: string;
  question_count: number;
  questions: QuizQuestion[];
}

interface QuestionFeedback {
  question_id: number;
  selected_answer: string;
  correct_answer: string;
  is_correct: boolean;
  explanation: string;
}

interface QuizResult {
  attempt_id: number;
  score: number;
  correct_count: number;
  total_questions: number;
  feedback: QuestionFeedback[];
}

export default function QuizAttemptPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const quizId = params.id;

  const [token, setToken] = useState("");
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [result, setResult] = useState<QuizResult | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  // Charger le Quiz et vérifier l'authentification.
  useEffect(() => {
    const storedToken = localStorage.getItem("token");

    if (!storedToken) {
      router.push("/auth");
      return;
    }

    setToken(storedToken);

    async function fetchQuiz() {
      try {
        const response = await fetch(
          `/api/v1/quizzes/${quizId}`,
          {
            method: "GET",
            cache: "no-store",
            headers: {
              Authorization: `Bearer ${storedToken}`,
            },
          }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.detail || data.error || "Impossible de charger le Quiz."
          );
        }

        setQuiz(data);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Erreur lors du chargement du Quiz."
        );
      } finally {
        setIsLoading(false);
      }
    }

    fetchQuiz();
  }, [quizId, router]);

  // Sélectionner une réponse.
  const handleAnswerChange = (
    questionId: number,
    answer: string
  ) => {
    setAnswers((previous) => ({
      ...previous,
      [questionId]: answer,
    }));
  };

  // Extraire la lettre A, B, C ou D d'une proposition.
  const getOptionLetter = (option: string, index: number) => {
    const match = option.match(/^([A-D])\s*\./);
    return match ? match[1] : ["A", "B", "C", "D"][index];
  };

  // Extraire le texte sans la lettre de la proposition.
  const getOptionText = (option: string) => {
    return option.replace(/^[A-D]\s*\.\s*/, "");
  };

  // Soumettre les réponses.
  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    if (!quiz || !token) {
      setError("Impossible de soumettre le Quiz.");
      return;
    }

    if (Object.keys(answers).length !== quiz.questions.length) {
      setError("Veuillez répondre à toutes les questions.");
      return;
    }

    setIsSubmitting(true);

    try {
      const response = await fetch(
        `/api/v1/quizzes/${quizId}/submit`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            answers,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || data.error || "La soumission a échoué."
        );
      }

      setResult(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Une erreur est survenue pendant la soumission."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // Affichage du chargement.
  if (isLoading) {
    return (
      <AppLayout>
        <div className="flex h-full items-center justify-center gap-3">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
          <p className="text-muted-foreground">Loading Quiz...</p>
        </div>
      </AppLayout>
    );
  }

  // Affichage d'une erreur de chargement.
  if (!quiz) {
    return (
      <AppLayout>
        <div className="flex h-full flex-col items-center justify-center gap-4 p-6">
          <XCircle className="h-12 w-12 text-destructive" />
          <h2 className="text-xl font-semibold">
            Quiz unavailable
          </h2>
          <p className="text-center text-sm text-muted-foreground">
            {error || "Quiz not found."}
          </p>
          <Button onClick={() => router.push("/quizzes")}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Quizzes
          </Button>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="flex h-full flex-col overflow-hidden">

        {/* Header */}
        <header className="flex items-center gap-3 border-b border-border bg-card px-4 py-4">
          <div className="md:hidden">
            <MobileSidebarToggle />
          </div>

          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-semibold">
              {quiz.title}
            </h1>
            <p className="text-sm text-muted-foreground">
              {quiz.difficulty.toUpperCase()} · {quiz.question_count} questions
            </p>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 md:p-8">
          <div className="mx-auto max-w-3xl space-y-6">

            {/* Résultat après soumission */}
            {result ? (
              <>
                <Card>
                  <CardContent className="flex flex-col items-center gap-4 py-8 text-center">
                    <Trophy className="h-14 w-14 text-yellow-500" />

                    <div>
                      <h2 className="text-2xl font-bold">
                        Quiz completed!
                      </h2>
                      <p className="text-sm text-muted-foreground">
                        Your answers have been submitted successfully.
                      </p>
                    </div>

                    <p className="text-5xl font-bold text-primary">
                      {result.score}%
                    </p>

                    <p className="text-muted-foreground">
                      {result.correct_count} correct answers out of{" "}
                      {result.total_questions}
                    </p>
                  </CardContent>
                </Card>

                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-bold">
                    Detailed correction
                  </h2>
                  <span className="text-sm text-muted-foreground">
                    Attempt #{result.attempt_id}
                  </span>
                </div>

                {result.feedback.map((item, index) => {
                  const question = quiz.questions.find(
                    (q) => q.id === item.question_id
                  );

                  return (
                    <Card key={item.question_id}>
                      <CardHeader>
                        <div className="flex items-start justify-between gap-3">
                          <CardTitle className="text-base">
                            Question {index + 1}
                          </CardTitle>

                          {item.is_correct ? (
                            <CheckCircle2 className="h-5 w-5 shrink-0 text-green-600" />
                          ) : (
                            <XCircle className="h-5 w-5 shrink-0 text-destructive" />
                          )}
                        </div>

                        <CardDescription className="text-base text-foreground">
                          {question?.question || "Question"}
                        </CardDescription>
                      </CardHeader>

                      <CardContent className="space-y-3">

                        <div className="rounded-lg bg-muted p-3">
                          <p className="text-xs font-semibold text-muted-foreground">
                            YOUR ANSWER
                          </p>
                          <p className="mt-1 text-sm font-medium">
                            {item.selected_answer}
                            {question && (
                              <>
                                {" — "}
                                {getOptionText(
                                  question.options.find(
                                    (option, optionIndex) =>
                                      getOptionLetter(option, optionIndex) ===
                                      item.selected_answer
                                  ) || ""
                                )}
                              </>
                            )}
                          </p>
                        </div>

                        <div className="rounded-lg border border-green-600/30 bg-green-600/5 p-3">
                          <p className="text-xs font-semibold text-green-700 dark:text-green-400">
                            CORRECT ANSWER
                          </p>
                          <p className="mt-1 text-sm font-medium">
                            {item.correct_answer}
                            {question && (
                              <>
                                {" — "}
                                {getOptionText(
                                  question.options.find(
                                    (option, optionIndex) =>
                                      getOptionLetter(option, optionIndex) ===
                                      item.correct_answer
                                  ) || ""
                                )}
                              </>
                            )}
                          </p>
                        </div>

                        <div className="space-y-1">
                          <p className="text-sm font-semibold">
                            Explanation
                          </p>
                          <p className="text-sm leading-relaxed text-muted-foreground">
                            {item.explanation}
                          </p>
                        </div>

                      </CardContent>
                    </Card>
                  );
                })}

                <Button
                  className="w-full"
                  onClick={() => router.push("/quizzes")}
                >
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Create another Quiz
                </Button>
              </>
            ) : (
              <>
                {/* Introduction */}
                <div>
                  <h2 className="text-2xl font-bold">
                    Answer the questions
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Select one answer for each question, then submit your Quiz.
                  </p>
                </div>

                {/* Formulaire des questions */}
                <form onSubmit={handleSubmit} className="space-y-6">

                  {quiz.questions.map((question, index) => (
                    <Card key={question.id}>
                      <CardHeader>
                        <CardTitle className="text-base">
                          Question {index + 1} / {quiz.questions.length}
                        </CardTitle>
                        <CardDescription className="text-base text-foreground">
                          {question.question}
                        </CardDescription>
                      </CardHeader>

                      <CardContent>
                        <RadioGroup
                          value={answers[question.id] || ""}
                          onValueChange={(value) =>
                            handleAnswerChange(question.id, value)
                          }
                          className="space-y-3"
                        >
                          {question.options.map((option, optionIndex) => {
                            const letter = getOptionLetter(
                              option,
                              optionIndex
                            );

                            return (
                              <div
                                key={letter}
                                className="flex items-center gap-3 rounded-lg border border-border p-3 transition-colors hover:bg-muted/50"
                              >
                                <RadioGroupItem
                                  value={letter}
                                  id={`question-${question.id}-${letter}`}
                                />

                                <Label
                                  htmlFor={`question-${question.id}-${letter}`}
                                  className="flex-1 cursor-pointer text-sm font-normal"
                                >
                                  <span className="mr-2 font-semibold">
                                    {letter}.
                                  </span>
                                  {getOptionText(option)}
                                </Label>
                              </div>
                            );
                          })}
                        </RadioGroup>
                      </CardContent>
                    </Card>
                  ))}

                  {/* Erreur */}
                  {error && (
                    <div
                      role="alert"
                      className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
                    >
                      {error}
                    </div>
                  )}

                  {/* Soumission */}
                  <Button
                    type="submit"
                    className="w-full gap-2"
                    size="lg"
                    disabled={
                      isSubmitting ||
                      Object.keys(answers).length !== quiz.questions.length
                    }
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="h-5 w-5 animate-spin" />
                        Submitting...
                      </>
                    ) : (
                      <>
                        <Send className="h-5 w-5" />
                        Submit Quiz
                      </>
                    )}
                  </Button>

                  <p className="text-center text-xs text-muted-foreground">
                    Make sure you have answered every question before submitting.
                  </p>
                </form>
              </>
            )}

          </div>
        </main>
      </div>
    </AppLayout>
  );
}

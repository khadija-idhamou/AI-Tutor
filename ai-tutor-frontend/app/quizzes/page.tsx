"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import {
  BookOpen,
  FileText,
  Loader2,
  Sparkles,
} from "lucide-react";

interface UploadedFile {
  id: number;
  filename: string;
  file_type: string;
  uploaded_at: string;
}

type SourceType = "topic" | "files" | "mixed";

export default function QuizzesPage() {
  const router = useRouter();

  const [token, setToken] = useState("");
  const [sourceType, setSourceType] = useState<SourceType>("topic");
  const [topic, setTopic] = useState("");
  const [selectedFileIds, setSelectedFileIds] = useState<number[]>([]);
  const [difficulty, setDifficulty] = useState("easy");
  const [questionCount, setQuestionCount] = useState("5");

  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [isLoadingFiles, setIsLoadingFiles] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState("");

  // Vérifier l'authentification et charger les fichiers.
  useEffect(() => {
    const storedToken = localStorage.getItem("token");

    if (!storedToken) {
      router.push("/auth");
      return;
    }

    setToken(storedToken);

    async function fetchFiles() {
      try {
        const response = await fetch("/api/v1/quizzes/files", {
          method: "GET",
          cache: "no-store",
          headers: {
            Authorization: `Bearer ${storedToken}`,
          },
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.detail || data.error || "Impossible de charger les fichiers."
          );
        }

        setFiles(data);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Erreur lors du chargement des fichiers."
        );
      } finally {
        setIsLoadingFiles(false);
      }
    }

    fetchFiles();
  }, [router]);

  // Sélectionner ou désélectionner un fichier.
  const toggleFile = (fileId: number) => {
    setSelectedFileIds((previous) =>
      previous.includes(fileId)
        ? previous.filter((id) => id !== fileId)
        : [...previous, fileId]
    );
  };

  // Créer le Quiz.
  const handleGenerateQuiz = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    if (!token) {
      setError("Vous devez être connecté.");
      return;
    }

    if (
      (sourceType === "topic" || sourceType === "mixed") &&
      !topic.trim()
    ) {
      setError("Veuillez saisir un sujet pour le Quiz.");
      return;
    }

    if (
      (sourceType === "files" || sourceType === "mixed") &&
      selectedFileIds.length === 0
    ) {
      setError("Veuillez sélectionner au moins un fichier.");
      return;
    }

    setIsGenerating(true);

    try {
      const response = await fetch("/api/v1/quizzes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          topic: topic.trim() || null,
          source_type: sourceType,
          source_file_ids: selectedFileIds,
          difficulty,
          question_count: Number(questionCount),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || data.error || "La génération du Quiz a échoué."
        );
      }

      if (!data.id) {
        throw new Error("Le Backend n'a pas retourné l'identifiant du Quiz.");
      }

      // Ouvrir le Quiz créé.
      router.push(`/quizzes/${data.id}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Une erreur est survenue."
      );
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <AppLayout>
      <div className="flex h-full flex-col overflow-hidden">
        <header className="flex items-center gap-3 border-b border-border bg-card px-4 py-4">
          <div className="md:hidden">
            <MobileSidebarToggle />
          </div>

          <div>
            <h1 className="text-lg font-semibold text-foreground">
              Create a Quiz
            </h1>
            <p className="text-sm text-muted-foreground">
              Test your knowledge with AI-generated questions.
            </p>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 md:p-8">
          <div className="mx-auto max-w-3xl space-y-6">

            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
                <BookOpen className="h-6 w-6 text-primary" />
              </div>

              <div>
                <h2 className="text-2xl font-bold">
                  Generate your Quiz
                </h2>
                <p className="text-sm text-muted-foreground">
                  Choose your source and customize your questions.
                </p>
              </div>
            </div>

            <form onSubmit={handleGenerateQuiz} className="space-y-6">

              {/* Source selection */}
              <Card>
                <CardHeader>
                  <CardTitle>1. Choose your source</CardTitle>
                  <CardDescription>
                    Where should the AI get the Quiz content?
                  </CardDescription>
                </CardHeader>

                <CardContent>
                  <RadioGroup
                    value={sourceType}
                    onValueChange={(value) =>
                      setSourceType(value as SourceType)
                    }
                    className="gap-4"
                  >
                    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-4">
                      <RadioGroupItem value="topic" className="mt-1" />
                      <div>
                        <p className="font-medium">Topic</p>
                        <p className="text-sm text-muted-foreground">
                          Generate questions from a subject.
                        </p>
                      </div>
                    </label>

                    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-4">
                      <RadioGroupItem value="files" className="mt-1" />
                      <div>
                        <p className="font-medium">Uploaded files</p>
                        <p className="text-sm text-muted-foreground">
                          Generate questions from your documents.
                        </p>
                      </div>
                    </label>

                    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-4">
                      <RadioGroupItem value="mixed" className="mt-1" />
                      <div>
                        <p className="font-medium">Topic + Files</p>
                        <p className="text-sm text-muted-foreground">
                          Combine a subject with your documents.
                        </p>
                      </div>
                    </label>
                  </RadioGroup>
                </CardContent>
              </Card>

              {/* Topic input */}
              {(sourceType === "topic" || sourceType === "mixed") && (
                <Card>
                  <CardHeader>
                    <CardTitle>2. Quiz topic</CardTitle>
                    <CardDescription>
                      Enter the subject you want to study.
                    </CardDescription>
                  </CardHeader>

                  <CardContent>
                    <Label htmlFor="topic">Topic</Label>
                    <Textarea
                      id="topic"
                      value={topic}
                      onChange={(event) => setTopic(event.target.value)}
                      placeholder="Example: English grammar, Critical Thinking, Data Structures..."
                      className="mt-2 min-h-24"
                    />
                  </CardContent>
                </Card>
              )}

              {/* File selection */}
              {(sourceType === "files" || sourceType === "mixed") && (
                <Card>
                  <CardHeader>
                    <CardTitle>3. Select your files</CardTitle>
                    <CardDescription>
                      Choose one or more previously uploaded documents.
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="space-y-3">

                    {isLoadingFiles ? (
                      <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Loading your files...
                      </div>
                    ) : files.length === 0 ? (
                      <p className="rounded-lg bg-muted p-4 text-sm text-muted-foreground">
                        No uploaded files found. Upload a PDF, TXT or MD file
                        from a conversation first.
                      </p>
                    ) : (
                      files.map((file) => (
                        <label
                          key={file.id}
                          className="flex cursor-pointer items-center gap-3 rounded-lg border border-border p-3 hover:bg-muted/50"
                        >
                          <Checkbox
                            checked={selectedFileIds.includes(file.id)}
                            onCheckedChange={() => toggleFile(file.id)}
                          />

                          <FileText className="h-5 w-5 shrink-0 text-primary" />

                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">
                              {file.filename}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {file.file_type.toUpperCase()} · File ID: {file.id}
                            </p>
                          </div>
                        </label>
                      ))
                    )}

                    {selectedFileIds.length > 0 && (
                      <p className="text-sm text-primary">
                        {selectedFileIds.length} file(s) selected.
                      </p>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* Quiz settings */}
              <Card>
                <CardHeader>
                  <CardTitle>4. Customize your Quiz</CardTitle>
                  <CardDescription>
                    Choose the difficulty and number of questions.
                  </CardDescription>
                </CardHeader>

                <CardContent className="grid gap-5 sm:grid-cols-2">

                  <div className="space-y-2">
                    <Label htmlFor="difficulty">Difficulty</Label>

                    <select
                      id="difficulty"
                      value={difficulty}
                      onChange={(event) => setDifficulty(event.target.value)}
                      className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    >
                      <option value="easy">Easy</option>
                      <option value="medium">Medium</option>
                      <option value="hard">Hard</option>
                    </select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="questionCount">
                      Number of questions
                    </Label>

                    <select
                      id="questionCount"
                      value={questionCount}
                      onChange={(event) => setQuestionCount(event.target.value)}
                      className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    >
                      {[5, 10, 15, 20].map((count) => (
                        <option key={count} value={count}>
                          {count} questions
                        </option>
                      ))}
                    </select>
                  </div>

                </CardContent>
              </Card>

              {/* Error message */}
              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
                >
                  {error}
                </div>
              )}

              {/* Generate button */}
              <Button
                type="submit"
                className="w-full gap-2"
                size="lg"
                disabled={isGenerating || isLoadingFiles}
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Generating Quiz...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-5 w-5" />
                    Generate Quiz
                  </>
                )}
              </Button>

              <p className="text-center text-xs text-muted-foreground">
                Your Quiz will be generated by AI and saved to your account.
              </p>

            </form>
          </div>
        </main>
      </div>
    </AppLayout>
  );
}

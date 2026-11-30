
from typing import List, Literal, Optional
from pydantic import BaseModel, Field


# Demande de création d'un Quiz
class QuizCreateRequest(BaseModel):
    topic: Optional[str] = None

    source_type: Literal["topic", "files", "mixed"]

    source_file_ids: List[int] = Field(default_factory=list)

    difficulty: Literal["easy", "medium", "hard"]

    question_count: int = Field(ge=1, le=20)


# Une question affichée à l'étudiant
class QuizQuestionResponse(BaseModel):
    id: int
    question: str
    options: List[str]


# Réponse envoyée lors du démarrage d'un Quiz
# Les bonnes réponses ne sont jamais exposées ici.
class QuizResponse(BaseModel):
    id: int
    title: str
    topic: Optional[str]
    difficulty: str
    question_count: int
    questions: List[QuizQuestionResponse]


# Réponses envoyées par l'étudiant
class QuizSubmitRequest(BaseModel):
    answers: dict[int, str]


# Résultat d'une tentative
class QuizResultResponse(BaseModel):
    attempt_id: int
    score: float
    correct_count: int
    total_questions: int
    feedback: List[dict]

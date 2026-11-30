from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.api.auth.routes import get_current_user

from app.models.user import User
from app.models.quiz import QuizQuestion
from app.models.chat import UploadedFile, ChatSession

from app.schemas.quiz import (
    QuizCreateRequest,
    QuizResponse,
    QuizQuestionResponse,
    QuizSubmitRequest,
    QuizResultResponse
)

from app.services.quiz_service import quiz_service
router = APIRouter(
    prefix="/quizzes",
    tags=["Quizzes"]
)
@router.get("/files")
def list_user_files(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    files = (
        db.query(UploadedFile)
        .join(
            ChatSession,
            UploadedFile.chat_session_id == ChatSession.id
        )
        .filter(ChatSession.user_id == current_user.id)
        .order_by(UploadedFile.uploaded_at.desc())
        .all()
    )

    return [
        {
            "id": file.id,
            "filename": file.filename,
            "file_type": file.file_type,
            "uploaded_at": file.uploaded_at
        }
        for file in files
    ]
@router.post("", response_model=QuizResponse)
def create_quiz(
    request: QuizCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # 1. Créer le Quiz avec le service
    quiz = quiz_service.create_quiz(
        db=db,
        user_id=current_user.id,
        topic=request.topic,
        source_type=request.source_type,
        source_file_ids=request.source_file_ids,
        difficulty=request.difficulty,
        question_count=request.question_count
    )

    # 2. Récupérer les questions enregistrées
    questions = (
        db.query(QuizQuestion)
        .filter(QuizQuestion.quiz_id == quiz.id)
        .all()
    )

    # 3. Préparer la réponse sans les bonnes réponses
    return QuizResponse(
        id=quiz.id,
        title=quiz.title,
        topic=quiz.topic,
        difficulty=quiz.difficulty,
        question_count=quiz.question_count,
        questions=[
            QuizQuestionResponse(
                id=question.id,
                question=question.question,
                options=question.options
            )
            for question in questions
        ]
    )
@router.get("/{quiz_id}", response_model=QuizResponse)
def get_quiz(
    quiz_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # 1. Vérifier que le Quiz appartient à l'utilisateur
    quiz = quiz_service.get_quiz(
        db=db,
        quiz_id=quiz_id,
        user_id=current_user.id
    )

    # 2. Récupérer les questions
    questions = (
        db.query(QuizQuestion)
        .filter(QuizQuestion.quiz_id == quiz.id)
        .all()
    )

    # 3. Retourner les questions sans les bonnes réponses
    return QuizResponse(
        id=quiz.id,
        title=quiz.title,
        topic=quiz.topic,
        difficulty=quiz.difficulty,
        question_count=quiz.question_count,
        questions=[
            QuizQuestionResponse(
                id=question.id,
                question=question.question,
                options=question.options
            )
            for question in questions
        ]
    )
@router.post(
    "/{quiz_id}/submit",
    response_model=QuizResultResponse
)
def submit_quiz(
    quiz_id: int,
    request: QuizSubmitRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    result = quiz_service.submit_quiz(
        db=db,
        quiz_id=quiz_id,
        user_id=current_user.id,
        answers=request.answers
    )

    return result
@router.get("/{quiz_id}/attempts")
def get_quiz_attempts(
    quiz_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    attempts = quiz_service.get_quiz_attempts(
        db=db,
        quiz_id=quiz_id,
        user_id=current_user.id
    )

    return [
        {
            "id": attempt.id,
            "score": attempt.score,
            "correct_count": attempt.correct_count,
            "total_questions": attempt.total_questions,
            "submitted_at": attempt.submitted_at
        }
        for attempt in attempts
    ]
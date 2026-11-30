
from sqlalchemy import (
    Column,
    Integer,
    BigInteger,
    String,
    Text,
    JSON,
    Float,
    DateTime,
    ForeignKey,
    func
)

from app.core.database import Base


class Quiz(Base):
    __tablename__ = "quizzes"

    id = Column(BigInteger, primary_key=True, autoincrement=True)

    # Utilisateur propriétaire du Quiz
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)

    # Informations générales
    title = Column(String(255), nullable=False)
    topic = Column(Text, nullable=True)
    difficulty = Column(String(20), nullable=False)
    question_count = Column(Integer, nullable=False)

    # Origine du contenu : topic, files ou mixed
    source_type = Column(String(20), nullable=False)
    source_file_ids = Column(JSON, nullable=True)

    # Anciennes colonnes conservées pour compatibilité
    status = Column(String(20), default="pending", nullable=False)
    score = Column(Float, nullable=True)
    submitted_at = Column(DateTime, nullable=True)

    created_at = Column(DateTime, server_default=func.now())


class QuizQuestion(Base):
    __tablename__ = "quiz_questions"

    id = Column(BigInteger, primary_key=True, autoincrement=True)

    # Quiz auquel appartient la question
    quiz_id = Column(
        BigInteger,
        ForeignKey("quizzes.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    question = Column(Text, nullable=False)
    options = Column(JSON, nullable=False)

    # Bonne réponse conservée côté backend
    correct_answer = Column(String(10), nullable=False)
    explanation = Column(Text, nullable=False)


class QuizAttempt(Base):
    __tablename__ = "quiz_attempts"

    id = Column(BigInteger, primary_key=True, autoincrement=True)

    # Quiz concerné
    quiz_id = Column(
        BigInteger,
        ForeignKey("quizzes.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    # Utilisateur ayant effectué la tentative
    user_id = Column(
        Integer,
        ForeignKey("users.id"),
        nullable=False,
        index=True
    )

    # Réponses : identifiant de question -> choix sélectionné
    answers = Column(JSON, nullable=False)

    # Résultat de cette tentative
    score = Column(Float, nullable=False)
    correct_count = Column(Integer, nullable=False)
    total_questions = Column(Integer, nullable=False)

    submitted_at = Column(DateTime, server_default=func.now())

import json
import os

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.quiz import Quiz, QuizQuestion, QuizAttempt
from app.models.chat import UploadedFile, ChatSession
from app.services.file_service import file_service
from app.services.groq_service import groq_service

class QuizService:

    def __init__(self):
        self.max_file_chars = 15000



    def _get_files_content(self, db: Session, file_ids: list[int], user_id: int) -> str:
        """
        Récupère le contenu des fichiers appartenant à l'utilisateur.
        """
        contents = []

        for file_id in file_ids:
            uploaded_file = (
                db.query(UploadedFile)
                .join(
                    ChatSession,
                    UploadedFile.chat_session_id == ChatSession.id
                )
                .filter(
                    UploadedFile.id == file_id,
                    ChatSession.user_id == user_id
                )
                .first()
            )

            if not uploaded_file:
                raise HTTPException(
                    status_code=404,
                    detail=f"Fichier {file_id} introuvable ou non autorisé."
                )

            if not os.path.isfile(uploaded_file.storage_path):
                raise HTTPException(
                    status_code=404,
                    detail=f"Le fichier {uploaded_file.filename} est introuvable sur le disque."
                )

            text = file_service.extract_text(
                uploaded_file.storage_path,
                uploaded_file.file_type
            )

            if not text.strip():
                raise HTTPException(
                    status_code=400,
                    detail=f"Impossible d'extraire le texte du fichier {uploaded_file.filename}."
                )

            contents.append(
                f"\n--- Fichier : {uploaded_file.filename} ---\n{text}"
            )

        return "\n".join(contents)[:self.max_file_chars]



    def _prepare_source_content(
        self,
        db: Session,
        topic: str | None,
        source_type: str,
        source_file_ids: list[int],
        user_id: int
    ) -> str:
        """
        Prépare le contenu qui sera utilisé pour générer le Quiz.
        """

        if source_type == "topic":
            if not topic or not topic.strip():
                raise HTTPException(
                    status_code=400,
                    detail="Veuillez saisir un sujet pour le Quiz."
                )

            return f"Sujet du Quiz : {topic.strip()}"

        if source_type == "files":
            if not source_file_ids:
                raise HTTPException(
                    status_code=400,
                    detail="Veuillez sélectionner au moins un fichier."
                )

            return self._get_files_content(
                db,
                source_file_ids,
                user_id
            )

        if source_type == "mixed":
            if not topic or not topic.strip():
                raise HTTPException(
                    status_code=400,
                    detail="Veuillez saisir un sujet pour le Quiz."
                )

            if not source_file_ids:
                raise HTTPException(
                    status_code=400,
                    detail="Veuillez sélectionner au moins un fichier."
                )

            file_content = self._get_files_content(
                db,
                source_file_ids,
                user_id
            )

            return (
                f"Sujet du Quiz : {topic.strip()}\n\n"
                f"Contenu des fichiers :\n{file_content}"
            )

        raise HTTPException(
            status_code=400,
            detail="Type de source invalide."
        )



    def _generate_questions(
        self,
        source_content: str,
        difficulty: str,
        question_count: int
    ) -> list[dict]:
        """
        Demande à Groq de générer les questions du Quiz au format JSON.
        """

        prompt = f"""
Tu es un professeur expérimenté.

Génère exactement {question_count} questions à choix multiples (QCM).

Niveau de difficulté : {difficulty}

Contenu à utiliser :
{source_content}

Règles :
1. Chaque question doit avoir exactement 4 propositions.
2. Les propositions doivent être identifiées par A, B, C et D.
3. Une seule proposition doit être correcte.
4. Les questions doivent être claires et pertinentes.
5. L'explication doit justifier la bonne réponse.
6. Utilise uniquement les informations du contenu fourni.
7. Ne génère aucune question en dehors de ce contenu.

Retourne uniquement un JSON valide, sans Markdown, sous cette structure :

{{
    "questions": [
        {{
            "question": "Texte de la question",
            "options": {{
                "A": "Proposition A",
                "B": "Proposition B",
                "C": "Proposition C",
                "D": "Proposition D"
            }},
            "correct_answer": "A",
            "explanation": "Explication de la bonne réponse"
        }}
    ]
}}
"""

        try:
            response = groq_service.chat_completion(
                messages=[
                    {
                        "role": "system",
                        "content": "Tu génères des QCM et tu respectes strictement le format JSON demandé."
                    },
                    {
                        "role": "user",
                        "content": prompt
                    }
                ],
                max_tokens=4000,
                temperature=0.5
            )

            data = json.loads(response)

            questions = data.get("questions")

            if not isinstance(questions, list) or len(questions) != question_count:
                raise ValueError("Le nombre de questions générées est incorrect.")

            for question in questions:
                if not isinstance(question, dict):
                    raise ValueError("Format de question invalide.")

                if not isinstance(question.get("question"), str) or not question["question"].strip():
                    raise ValueError("Texte de question manquant.")

                options = question.get("options")

                if not isinstance(options, dict) or set(options.keys()) != {"A", "B", "C", "D"}:
                    raise ValueError("Chaque question doit contenir quatre propositions A, B, C et D.")

                if not all(isinstance(options[key], str) and options[key].strip() for key in ["A", "B", "C", "D"]):
                    raise ValueError("Une ou plusieurs propositions sont invalides.")

                if question.get("correct_answer") not in ["A", "B", "C", "D"]:
                    raise ValueError("La bonne réponse est invalide.")

                if not isinstance(question.get("explanation"), str) or not question["explanation"].strip():
                    raise ValueError("L'explication de la réponse est manquante.")

                question["options"] = [
                    f"{key}. {options[key]}"
                    for key in ["A", "B", "C", "D"]
                ]

            return questions

        except (json.JSONDecodeError, ValueError, TypeError) as e:
            raise HTTPException(
                status_code=502,
                detail=f"Réponse invalide du service IA : {str(e)}"
            )

        except Exception as e:
            raise HTTPException(
                status_code=502,
                detail="Impossible de générer le Quiz avec le service IA."
            )
    def create_quiz(
        self,
        db: Session,
        user_id: int,
        topic: str | None,
        source_type: str,
        source_file_ids: list[int],
        difficulty: str,
        question_count: int
    ) -> Quiz:
        """
        Génère un Quiz et enregistre le Quiz et ses questions dans MySQL.
        """

        # 1. Préparer le contenu source
        source_content = self._prepare_source_content(
            db=db,
            topic=topic,
            source_type=source_type,
            source_file_ids=source_file_ids,
            user_id=user_id
        )

        # 2. Générer les questions avec Groq
        questions = self._generate_questions(
            source_content=source_content,
            difficulty=difficulty,
            question_count=question_count
        )

        # 3. Définir le titre du Quiz
        if topic and topic.strip():
            title = topic.strip()[:255]
        else:
            title = "Quiz basé sur les fichiers"

        # 4. Créer le Quiz
        quiz = Quiz(
            user_id=user_id,
            title=title,
            topic=topic,
            difficulty=difficulty,
            question_count=question_count,
            source_type=source_type,
            source_file_ids=source_file_ids or None,
            status="pending"
        )

        try:
            db.add(quiz)
            db.flush()

            # 5. Enregistrer chaque question
            for question_data in questions:
                question = QuizQuestion(
                    quiz_id=quiz.id,
                    question=question_data["question"],
                    options=question_data["options"],
                    correct_answer=question_data["correct_answer"],
                    explanation=question_data["explanation"]
                )

                db.add(question)

            db.commit()
            db.refresh(quiz)

            return quiz

        except Exception:
            db.rollback()
            raise HTTPException(
                status_code=500,
                detail="Erreur lors de l'enregistrement du Quiz."
            )
    def get_quiz(
        self,
        db: Session,
        quiz_id: int,
        user_id: int
    ) -> Quiz:
        """
        Récupère un Quiz uniquement s'il appartient à l'utilisateur.
        """

        quiz = (
            db.query(Quiz)
            .filter(
                Quiz.id == quiz_id,
                Quiz.user_id == user_id
            )
            .first()
        )

        if not quiz:
            raise HTTPException(
                status_code=404,
                detail="Quiz introuvable."
            )

        return quiz
    def submit_quiz(
        self,
        db: Session,
        quiz_id: int,
        user_id: int,
        answers: dict[int, str]
    ) -> dict:
        """
        Corrige les réponses et enregistre une tentative.
        """

        # 1. Vérifier que le Quiz appartient à l'utilisateur
        quiz = self.get_quiz(db, quiz_id, user_id)

        # 2. Récupérer les questions
        questions = (
            db.query(QuizQuestion)
            .filter(QuizQuestion.quiz_id == quiz.id)
            .all()
        )

        if not questions:
            raise HTTPException(
                status_code=404,
                detail="Ce Quiz ne contient aucune question."
            )

        question_ids = {question.id for question in questions}

        # 3. Vérifier les identifiants des réponses envoyées
        if set(answers.keys()) != question_ids:
            raise HTTPException(
                status_code=400,
                detail="Vous devez répondre à toutes les questions du Quiz."
            )

        # 4. Corriger les réponses
        correct_count = 0
        feedback = []

        for question in questions:
            selected_answer = answers[question.id]

            if selected_answer not in ["A", "B", "C", "D"]:
                raise HTTPException(
                    status_code=400,
                    detail="Une réponse contient une proposition invalide."
                )

            is_correct = selected_answer == question.correct_answer

            if is_correct:
                correct_count += 1

            feedback.append({
                "question_id": question.id,
                "selected_answer": selected_answer,
                "correct_answer": question.correct_answer,
                "is_correct": is_correct,
                "explanation": question.explanation
            })

        # 5. Calculer le score sur 100
        total_questions = len(questions)
        score = round((correct_count / total_questions) * 100, 2)

        # 6. Enregistrer la tentative
        attempt = QuizAttempt(
            quiz_id=quiz.id,
            user_id=user_id,
            answers={str(key): value for key, value in answers.items()},
            score=score,
            correct_count=correct_count,
            total_questions=total_questions
        )

        try:
            db.add(attempt)
            db.commit()
            db.refresh(attempt)

        except Exception:
            db.rollback()
            raise HTTPException(
                status_code=500,
                detail="Erreur lors de l'enregistrement de votre tentative."
            )

        # 7. Retourner le résultat et les explications
        return {
            "attempt_id": attempt.id,
            "score": score,
            "correct_count": correct_count,
            "total_questions": total_questions,
            "feedback": feedback
        }
    def get_quiz_attempts(
        self,
        db: Session,
        quiz_id: int,
        user_id: int
    ) -> list[QuizAttempt]:
        """
        Récupère l'historique des tentatives d'un Quiz.
        """

        # Vérifier que le Quiz appartient à l'utilisateur
        quiz = self.get_quiz(db, quiz_id, user_id)

        # Récupérer les tentatives de cet utilisateur
        attempts = (
            db.query(QuizAttempt)
            .filter(
                QuizAttempt.quiz_id == quiz.id,
                QuizAttempt.user_id == user_id
            )
            .order_by(QuizAttempt.submitted_at.desc())
            .all()
        )

        return attempts
quiz_service = QuizService()
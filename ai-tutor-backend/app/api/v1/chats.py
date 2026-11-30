
import re

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel

from app.core.database import get_db
from app.models.chat import ChatSession, Message, SenderEnum
from app.models.user import User
from app.api.auth.routes import get_current_user
from app.services.context_engine import context_engine
from app.services.groq_service import groq_service


router = APIRouter(prefix="/chats", tags=["chats"])


class CreateChatRequest(BaseModel):
    title: str


class SendMessageRequest(BaseModel):
    content: str


# --------------------------------------------------
# VALIDATE CITATIONS
# --------------------------------------------------

def validate_citations(ai_response: str, sources: list) -> str:
    """
    Vérifie que les citations correspondent aux sources récupérées.

    - Conserve les citations valides.
    - Supprime les citations inexistantes.
    - N'ajoute jamais automatiquement des sources.
    """

    citation_pattern = r"[【\[]S\d+[】\]]"

    if not sources:
        return re.sub(
            citation_pattern,
            "",
            ai_response
        ).strip()

    allowed_sources = {
        source["source_id"]
        for source in sources
    }

    def clean_citation(match):
        source_id = match.group(0).strip("[]【】")

        if source_id in allowed_sources:
            return f"[{source_id}]"

        return ""

    ai_response = re.sub(
        citation_pattern,
        clean_citation,
        ai_response
    )

    return ai_response.strip()


# --------------------------------------------------
# CREATE CHAT
# --------------------------------------------------

@router.post("/")
def create_chat(
    request: CreateChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):

    chat = ChatSession(
        user_id=current_user.id,
        title=request.title
    )

    db.add(chat)
    db.commit()
    db.refresh(chat)

    return {
        "id": chat.id,
        "title": chat.title,
        "created_at": str(chat.created_at)
    }


# --------------------------------------------------
# GET CHAT MESSAGES
# --------------------------------------------------

@router.get("/{session_id}/messages")
def get_messages(
    session_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):

    chat = db.query(ChatSession).filter(
        ChatSession.id == session_id,
        ChatSession.user_id == current_user.id
    ).first()

    if not chat:
        raise HTTPException(
            status_code=404,
            detail="Chat not found"
        )

    messages = (
        db.query(Message)
        .filter(Message.chat_session_id == session_id)
        .order_by(Message.created_at)
        .all()
    )

    return [
        {
            "id": msg.id,
            "sender": msg.sender.value,
            "content": msg.content,
            "created_at": str(msg.created_at),
            "sources": msg.sources or []
        }
        for msg in messages
    ]


# --------------------------------------------------
# SEND MESSAGE
# --------------------------------------------------

@router.post("/{session_id}/messages")
def send_message(
    session_id: int,
    request: SendMessageRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):

    # 1. Verify chat ownership

    chat = db.query(ChatSession).filter(
        ChatSession.id == session_id,
        ChatSession.user_id == current_user.id
    ).first()

    if not chat:
        raise HTTPException(
            status_code=404,
            detail="Chat not found"
        )

    if not request.content.strip():
        raise HTTPException(
            status_code=400,
            detail="Message cannot be empty"
        )

    # 2. Save user message

    user_msg = Message(
        chat_session_id=session_id,
        sender=SenderEnum.user,
        content=request.content
    )

    db.add(user_msg)
    db.commit()
    db.refresh(user_msg)

    # 3. Index user message

    context_engine.ingest_message(
        db=db,
        session_id=session_id,
        message_id=user_msg.id,
        text=request.content,
        sender="user"
    )

    # 4. Retrieve relevant document passages

    retrieval = context_engine.retrieve_context_with_sources(
        db=db,
        session_id=session_id,
        query=request.content,
        top_k=3
    )

    context = retrieval["context"]
    sources = retrieval["sources"]

    # Debug information

    print("\n========== RETRIEVED CONTEXT ==========")
    print(context)

    print("\n========== RETRIEVED SOURCES ==========")
    print(sources)

    print("=======================================\n")

    # 5. Generate AI response

    # Do not call Groq if no relevant document context exists.

    if not context or not sources:

        ai_response = (
            "Je n'ai pas trouvé d'information pertinente "
            "pour répondre à cette question dans les passages "
            "récupérés des documents."
        )

    else:

        system_prompt = """
You are an intelligent educational AI tutor.

Your role is to answer questions about uploaded documents
using ONLY the document context provided below.

IMPORTANT RULES:

1. Read all retrieved document sections carefully.

2. Each section contains:
   - A source identifier such as [S1] or [S2].
   - The filename.
   - The exact page number.
   - The extracted text.

3. Use only information explicitly supported by the
   retrieved context.

4. Cite every factual paragraph using the exact source
   identifier associated with the information.

5. Put citations directly after the relevant sentence
   or paragraph.

6. Example:
   The servlet creates its own Utilisateur object [S1].

7. Never invent source identifiers, page numbers,
   filenames or citations.

8. If multiple sources support an explanation,
   cite each relevant source.

9. Do not cite a source just because it was retrieved.
   It must directly support the statement.

10. If the user asks about a specific page and that page
    is not present in the retrieved context, explain that
    its content was not retrieved.

11. If the retrieved context does not contain the answer,
    clearly explain that the information was not found.
    Do not add citations to this refusal.

12. Answer in the same language as the user's question.

13. Give clear, organized and educational explanations.

14. Do not use external knowledge to pretend that
    information comes from the uploaded documents.
"""

        messages = [
            {
                "role": "system",
                "content": system_prompt
            },
            {
                "role": "system",
                "content": (
                    "RETRIEVED DOCUMENT CONTEXT:\n\n"
                    "Use these sections as the only document "
                    "evidence for your answer.\n\n"
                    f"{context}"
                )
            },
            {
                "role": "user",
                "content": request.content
            }
        ]

        # Call Groq

        ai_response = groq_service.chat_completion(
            messages,
            max_tokens=700
        )

    # 6. Validate citations

    ai_response = validate_citations(
        ai_response=ai_response,
        sources=sources
    )

    print("\n========== FINAL AI RESPONSE ==========")
    print(ai_response)
    print("=======================================\n")

    # 7. Save AI response with its RAG sources

    ai_msg = Message(
        chat_session_id=session_id,
        sender=SenderEnum.ai,
        content=ai_response,
        sources=sources or []
    )

    db.add(ai_msg)
    db.commit()
    db.refresh(ai_msg)

    # 8. Index AI response

    context_engine.ingest_message(
        db=db,
        session_id=session_id,
        message_id=ai_msg.id,
        text=ai_response,
        sender="ai"
    )

    # 9. Return messages and sources

    return {
        "user_message": {
            "id": user_msg.id,
            "content": user_msg.content,
            "created_at": str(user_msg.created_at)
        },
        "ai_message": {
            "id": ai_msg.id,
            "content": ai_msg.content,
            "created_at": str(ai_msg.created_at),
            "sources": ai_msg.sources or []
        },
        "sources": ai_msg.sources or []
    }

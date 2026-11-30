
import os

from fastapi import APIRouter, Depends, UploadFile, File, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db

from app.models.chat import (
    UploadedFile,
    ChatSession,
    Summary,
    Message,
    SenderEnum
)

from app.models.user import User
from app.api.auth.routes import get_current_user

from app.schemas.summary import SummaryRequest

from app.services.file_service import file_service
from app.services.context_engine import context_engine
from app.services.groq_service import groq_service


router = APIRouter(prefix="/files", tags=["files"])


# ==========================================
# 1. UPLOAD ENDPOINT
# Supports PDF, TXT and MD files
# ==========================================

@router.post("/upload/{session_id}")
async def upload_file(
    session_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db)
):
    """Upload and process a document."""

    # 1. Validate filename
    if not file.filename or "." not in file.filename:
        raise HTTPException(
            status_code=400,
            detail="Invalid filename"
        )

    # 2. Validate file type
    allowed_types = ["pdf", "txt", "md"]

    file_ext = file.filename.rsplit(".", 1)[-1].lower()

    if file_ext not in allowed_types:
        raise HTTPException(
            status_code=400,
            detail="File type not supported"
        )

    # 3. Verify that the chat session exists
    chat_session = db.query(ChatSession).filter(
        ChatSession.id == session_id
    ).first()

    if not chat_session:
        raise HTTPException(
            status_code=404,
            detail="Chat session not found"
        )

    # 4. Save uploaded file
    try:
        file_path, file_size = file_service.save_file(
            file,
            session_id
        )

    except Exception as e:
        print(f"File saving error: {e}")

        raise HTTPException(
            status_code=500,
            detail="Could not save uploaded file"
        )

    # 5. Save file information in database
    uploaded_file = UploadedFile(
        chat_session_id=session_id,
        filename=file.filename,
        file_type=file_ext,
        storage_path=file_path,
        file_size=file_size
    )

    try:
        db.add(uploaded_file)
        db.commit()
        db.refresh(uploaded_file)

    except Exception as e:
        db.rollback()
        print(f"Database upload error: {e}")

        raise HTTPException(
            status_code=500,
            detail="Could not save file information"
        )

    # 6. Extract document page by page
    try:
        pages = file_service.extract_pages(
            file_path,
            file_ext
        )

    except Exception as e:
        print(f"Document extraction error: {e}")

        raise HTTPException(
            status_code=500,
            detail="Could not extract document content"
        )

    # 7. Check extracted content
    has_text = any(
        page.get("text", "").strip()
        for page in pages
    )

    if not has_text:
        return {
            "id": uploaded_file.id,
            "filename": uploaded_file.filename,
            "file_type": uploaded_file.file_type,
            "file_size": uploaded_file.file_size,
            "text_extracted": False,
            "message": "File uploaded, but no readable text was extracted.",
            "uploaded_at": str(uploaded_file.uploaded_at)
        }

    # 8. Ingest extracted pages into the RAG context engine
    try:
        context_engine.ingest_file(
            db=db,
            session_id=session_id,
            file_id=uploaded_file.id,
            pages=pages
        )

    except Exception as e:
        print(f"File indexing error: {e}")

        raise HTTPException(
            status_code=500,
            detail="File uploaded, but document indexing failed"
        )

    # 9. Return upload information
    return {
        "id": uploaded_file.id,
        "filename": uploaded_file.filename,
        "file_type": uploaded_file.file_type,
        "file_size": uploaded_file.file_size,
        "text_extracted": True,
        "uploaded_at": str(uploaded_file.uploaded_at)
    }


# ==========================================
# 2. CUSTOMIZABLE SUMMARY ENDPOINT
# ==========================================

@router.post("/{file_id}/summarize")
def generate_summary(
    file_id: int,
    request: SummaryRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Generate and save a customizable document summary."""

    # 1. Find uploaded file and verify ownership
    uploaded_file = (
        db.query(UploadedFile)
        .join(
            ChatSession,
            UploadedFile.chat_session_id == ChatSession.id
        )
        .filter(
            UploadedFile.id == file_id,
            ChatSession.user_id == current_user.id
        )
        .first()
    )

    if not uploaded_file:
        raise HTTPException(
            status_code=404,
            detail="Document not found"
        )

    # 2. Verify that the file exists
    if not os.path.isfile(uploaded_file.storage_path):
        raise HTTPException(
            status_code=404,
            detail="Document file not found on server"
        )

    # 3. Extract document text
    try:
        document_text = file_service.extract_text(
            uploaded_file.storage_path,
            uploaded_file.file_type
        )

    except Exception as e:
        print(f"Document extraction error: {e}")

        raise HTTPException(
            status_code=500,
            detail="Could not extract document text"
        )

    if not document_text or not document_text.strip():
        raise HTTPException(
            status_code=400,
            detail="No text could be extracted from this document"
        )

    # 4. Summary length instructions
    length_instructions = {
        "short": (
            "Write a very concise summary containing "
            "only the essential ideas."
        ),
        "medium": (
            "Write a balanced summary covering the main "
            "ideas and important details."
        ),
        "detailed": (
            "Write a comprehensive summary covering the main "
            "ideas, explanations, and important details."
        )
    }

    # 5. Summary style instructions
    style_instructions = {
        "paragraph": (
            "Present the summary as well-organized paragraphs."
        ),
        "bullet_points": (
            "Present the summary as clear bullet points. "
            "Group related ideas when appropriate."
        ),
        "faq": (
            "Present the summary as questions and answers. "
            "Include the most important questions about the document."
        )
    }

    # 6. Build prompt
    system_prompt = f"""
You are an expert document summarization assistant.

Summarize the provided document.

Length:
{length_instructions[request.length]}

Style:
{style_instructions[request.style]}

Rules:
- Use only information from the document.
- Preserve important facts and concepts.
- Do not invent information.
- Write clearly.
- Avoid unnecessary repetition.
"""

    messages = [
        {
            "role": "system",
            "content": system_prompt
        },
        {
            "role": "user",
            "content": (
                "Summarize this document:\n\n"
                f"{document_text[:25000]}"
            )
        }
    ]

    # 7. Generate summary using Groq
    token_limits = {
        "short": 300,
        "medium": 700,
        "detailed": 1200
    }

    try:
        summary_content = groq_service.chat_completion(
            messages,
            max_tokens=token_limits[request.length],
            temperature=0.3
        )

        if (
            not isinstance(summary_content, str)
            or not summary_content.strip()
        ):
            raise ValueError(
                "Groq returned an empty summary."
            )

        summary_content = summary_content.strip()

    except Exception as e:
        print(f"Summary generation error: {e}")

        raise HTTPException(
            status_code=502,
            detail=f"AI summary generation failed: {str(e)}"
        )

    # 8. Save summary and assistant message
    summary = Summary(
        chat_session_id=uploaded_file.chat_session_id,
        content=summary_content
    )

    ai_message = Message(
        chat_session_id=uploaded_file.chat_session_id,
        sender=SenderEnum.ai,
        content=(
            f"Here is the summary of **{uploaded_file.filename}**:\n\n"
            f"{summary_content}"
        )
    )

    try:
        db.add(summary)
        db.add(ai_message)
        db.commit()

        db.refresh(summary)
        db.refresh(ai_message)

    except Exception as e:
        db.rollback()
        print(f"Database save error: {e}")

        raise HTTPException(
            status_code=500,
            detail="Could not save the generated summary in chat"
        )

    # 9. Return response to frontend
    return {
        "summary_id": summary.id,
        "message_id": ai_message.id,
        "file_id": uploaded_file.id,
        "filename": uploaded_file.filename,
        "length": request.length,
        "style": request.style,
        "content": summary_content,
        "created_at": str(ai_message.created_at)
    }

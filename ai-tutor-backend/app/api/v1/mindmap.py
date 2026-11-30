
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel

from app.core.database import get_db
from app.models.chat import ChatSession, MindMap
from app.models.user import User
from app.api.auth.routes import get_current_user

from app.services.context_engine import context_engine
from app.services.mindmap_service import generate_mindmap


router = APIRouter(
    prefix="/mindmap",
    tags=["mindmap"]
)


class MindmapRequest(BaseModel):
    topic: str


# -----------------------------------------
# GENERATE AND SAVE MIND MAP
# -----------------------------------------

@router.post("/{session_id}")
def create_mindmap(
    session_id: int,
    request: MindmapRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    topic = request.topic.strip()

    if not topic:
        raise HTTPException(
            status_code=400,
            detail="Topic cannot be empty"
        )

    chat = db.query(ChatSession).filter(
        ChatSession.id == session_id,
        ChatSession.user_id == current_user.id
    ).first()

    if not chat:
        raise HTTPException(
            status_code=404,
            detail="Chat session not found"
        )

    retrieval = context_engine.retrieve_context_with_sources(
        db=db,
        session_id=session_id,
        query=topic,
        top_k=8
    )

    context = retrieval["context"]
    sources = retrieval["sources"]

    if not context or not sources:
        raise HTTPException(
            status_code=404,
            detail="No relevant document content found for this topic"
        )

    try:
        mindmap_code = generate_mindmap(
            context=context,
            topic=topic
        )

        if not mindmap_code or not mindmap_code.strip():
            raise ValueError("Empty mind map generated")

        # Store the topic, Mermaid code and sources in JSON
        graph_data = {
            "topic": topic,
            "mindmap": mindmap_code,
            "sources": sources
        }

        # One Mind Map per session:
        # update it if it already exists
        saved_mindmap = db.query(MindMap).filter(
            MindMap.chat_session_id == session_id
        ).first()

        if saved_mindmap:
            saved_mindmap.graph_json = graph_data
        else:
            saved_mindmap = MindMap(
                chat_session_id=session_id,
                graph_json=graph_data
            )
            db.add(saved_mindmap)

        db.commit()
        db.refresh(saved_mindmap)

        return {
            "id": saved_mindmap.id,
            "session_id": session_id,
            "topic": topic,
            "mindmap": mindmap_code,
            "sources": sources,
            "created_at": saved_mindmap.created_at,
            "updated_at": saved_mindmap.updated_at
        }

    except HTTPException:
        db.rollback()
        raise

    except Exception as e:
        db.rollback()
        print(f"Mind Map generation/save error: {e}")

        raise HTTPException(
            status_code=502,
            detail="Could not generate or save the mind map"
        )


# -----------------------------------------
# GET SAVED MIND MAP
# -----------------------------------------

@router.get("/{session_id}")
def get_mindmap(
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
            detail="Chat session not found"
        )

    saved_mindmap = db.query(MindMap).filter(
        MindMap.chat_session_id == session_id
    ).first()

    if not saved_mindmap:
        return {
            "session_id": session_id,
            "mindmap": None
        }

    graph_data = saved_mindmap.graph_json or {}

    # Support the new JSON structure and old string values
    if isinstance(graph_data, str):
        mindmap_code = graph_data
        topic = ""
        sources = []
    else:
        mindmap_code = graph_data.get("mindmap", "")
        topic = graph_data.get("topic", "")
        sources = graph_data.get("sources", [])

    return {
        "id": saved_mindmap.id,
        "session_id": session_id,
        "topic": topic,
        "mindmap": mindmap_code,
        "sources": sources,
        "created_at": saved_mindmap.created_at,
        "updated_at": saved_mindmap.updated_at
    }

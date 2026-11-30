
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.core.database import engine, Base

from app.api.v1 import chats, files, sessions, mindmap, quizzes
from app.api.auth.routes import router as auth_router
from app.models import quiz

# Create database tables
Base.metadata.create_all(bind=engine)

# Initialize FastAPI
app = FastAPI(
    title=settings.APP_NAME,
    version=settings.VERSION,
    debug=settings.DEBUG
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register routers
app.include_router(auth_router, prefix="/api")
app.include_router(chats.router, prefix="/api/v1")
app.include_router(files.router, prefix="/api/v1")
app.include_router(sessions.router, prefix="/api/v1")
app.include_router(mindmap.router, prefix="/api/v1")
app.include_router(quizzes.router, prefix="/api/v1")


@app.get("/")
def root():
    return {"status": "running"}


@app.get("/health")
def health():
    return {"status": "ok"}

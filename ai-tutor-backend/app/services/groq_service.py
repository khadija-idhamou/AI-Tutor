
import time
from collections import deque
from threading import Lock
from typing import List

from groq import Groq
from sentence_transformers import SentenceTransformer

from app.core.config import settings


class GroqRateLimiter:
    """
    Simple request rate limiter.

    Limits the number of Groq requests per minute.
    This does not track the daily token quota.
    """

    def __init__(self, max_per_minute: int = 30):
        self.requests = deque()
        self.max_per_minute = max_per_minute
        self.lock = Lock()

    def wait_if_needed(self):
        with self.lock:
            while True:
                now = time.time()

                # Remove requests older than 60 seconds
                while self.requests and now - self.requests[0] >= 60:
                    self.requests.popleft()

                if len(self.requests) < self.max_per_minute:
                    self.requests.append(time.time())
                    return

                sleep_time = 60 - (now - self.requests[0])

                if sleep_time > 0:
                    print(
                        f"Rate limit reached. "
                        f"Waiting {sleep_time:.1f} seconds..."
                    )

                    time.sleep(sleep_time)


class GroqService:
    """
    AI service:
    - Local embeddings with Sentence Transformers.
    - Chat completion with Groq.
    """

    def __init__(self):
        if not settings.GROQ_API_KEY:
            raise ValueError("GROQ_API_KEY is missing.")

        self.client = Groq(
            api_key=settings.GROQ_API_KEY
        )

        self.limiter = GroqRateLimiter(
            max_per_minute=30
        )

        print("Loading local embedding model...")

        self.embedding_model = SentenceTransformer(
            "all-MiniLM-L6-v2"
        )

        # This model supports a maximum of 256 tokens.
        self.embedding_model.max_seq_length = 256

        self.embedding_dimension = (
            self.embedding_model.get_sentence_embedding_dimension()
        )

        print(
            "Embedding model loaded successfully. "
            f"Dimension: {self.embedding_dimension}"
        )

    def create_embedding(self, text: str) -> List[float]:
        """
        Generate a normalized local embedding.

        IMPORTANT:
        The same model must be used for PDF indexing
        and question searching.
        """

        if not isinstance(text, str) or not text.strip():
            raise ValueError("Cannot create an embedding from empty text.")

        try:
            embedding = self.embedding_model.encode(
                text.strip(),
                convert_to_numpy=True,
                normalize_embeddings=True,
                show_progress_bar=False
            )

            return embedding.astype(float).tolist()

        except Exception as e:
            print(f"Embedding generation error: {e}")
            raise

    def chat_completion(
        self,
        messages: List[dict],
        max_tokens: int = 4000,
        temperature: float = 0.3
    ) -> str:
        """
        Generate an answer using the configured Groq model.
        """

        if not messages:
            raise ValueError("Messages cannot be empty.")

        self.limiter.wait_if_needed()

        try:
            response = self.client.chat.completions.create(
                model=settings.GROQ_CHAT_MODEL,
                messages=messages,
                max_tokens=max_tokens,
                temperature=temperature
            )

            content = response.choices[0].message.content

            if not content or not content.strip():
                finish_reason = response.choices[0].finish_reason

                print("Groq returned an empty response.")
                print("Finish reason:", finish_reason)
                print("Model:", settings.GROQ_CHAT_MODEL)

                raise RuntimeError(
                    f"Groq returned an empty response. Finish reason: {finish_reason}"
                )

            return content.strip()
        except Exception as e:
            print(f"Groq chat completion error: {e}")
            raise


# Global service instance
groq_service = GroqService()

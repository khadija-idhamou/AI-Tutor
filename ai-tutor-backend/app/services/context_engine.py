
import re

from typing import List, Dict, Optional
from sqlalchemy.orm import Session

from app.services.groq_service import groq_service
from app.services.vector_service import vector_service

from app.models.chat import (
    EnhancedContext,
    UploadedFile
)


class ContextEngine:
    """
    Core Context Engine.

    1. Indexes chat messages and uploaded PDF files.
    2. Generates local embeddings.
    3. Stores embeddings in vector storage.
    4. Retrieves relevant document passages.
    5. Associates passages with source files and pages.
    6. Uses hybrid search:
       - Vector similarity
       - Lexical matching
    """

    STOP_WORDS = {
        # French
        "le", "la", "les", "un", "une", "des", "du", "de", "d",
        "et", "ou", "en", "dans", "sur", "pour", "par", "avec",
        "ce", "cet", "cette", "ces", "est", "sont", "qui", "que",
        "quoi", "comment", "pourquoi", "explique", "expliquer",
        "donne", "donner", "présente", "présentées", "présenter",
        "principale", "principales", "notion", "notions",
        "cours", "document", "fichier", "information", "informations",

        # English
        "the", "a", "an", "and", "or", "of", "to", "in", "on",
        "for", "with", "is", "are", "what", "how", "explain",
        "that", "this", "these", "those", "tell", "me", "please",
        "can", "could", "would", "do", "does"
    }

    # --------------------------------------------------
    # KEYWORD EXTRACTION
    # --------------------------------------------------

    def _extract_keywords(self, text: str) -> set:
        """Extract useful keywords from a text."""

        if not text:
            return set()

        words = re.findall(r"\b\w+\b", text.lower())

        return {
            word for word in words
            if len(word) > 1 and word not in self.STOP_WORDS
        }

    # --------------------------------------------------
    # LEXICAL SCORE
    # --------------------------------------------------

    def _calculate_lexical_score(
        self,
        query_keywords: set,
        text: str
    ) -> float:
        """
        Calculate the proportion of query keywords
        found in a document passage.
        """

        if not query_keywords or not text:
            return 0.0

        document_keywords = self._extract_keywords(text)

        matching_keywords = query_keywords.intersection(
            document_keywords
        )

        return len(matching_keywords) / len(query_keywords)

    # --------------------------------------------------
    # INGEST CHAT MESSAGE
    # --------------------------------------------------

    def ingest_message(
        self,
        db: Session,
        session_id: int,
        message_id: int,
        text: str,
        sender: str
    ):
        """Index a chat message in vector storage."""

        if not text or not text.strip():
            return

        embedding = groq_service.create_embedding(text)

        vector_service.add_embedding(
            session_id=session_id,
            text=text,
            embedding=embedding,
            metadata={
                "type": "message",
                "sender": sender,
                "message_id": message_id
            },
            doc_id=f"msg_{message_id}"
        )

        self._update_context_summary(db, session_id)

        print(
            f"Message {message_id} indexed successfully."
        )

    # --------------------------------------------------
    # INGEST PDF FILE
    # --------------------------------------------------

    def ingest_file(
        self,
        db: Session,
        session_id: int,
        file_id: int,
        pages: List[Dict]
    ):
        """
        Index all PDF pages.

        Each page is divided into overlapping chunks.
        No artificial limit is applied to the number
        of chunks per page.
        """

        chunk_size = 1000
        overlap = 150

        if not pages:
            print(f"No pages to index for file {file_id}.")
            return

        for page in pages:

            page_text = page.get("text", "")
            page_number = page.get("page_number")

            if not isinstance(page_text, str):
                continue

            page_text = page_text.strip()

            if not page_text:
                continue

            chunks = []
            start = 0

            while start < len(page_text):

                end = min(
                    start + chunk_size,
                    len(page_text)
                )

                # Try to finish at a word boundary.
                if end < len(page_text):

                    space_position = page_text.rfind(
                        " ",
                        start,
                        end
                    )

                    if space_position > start:
                        end = space_position

                chunk = page_text[start:end].strip()

                if chunk:
                    chunks.append(chunk)

                if end >= len(page_text):
                    break

                start = max(
                    end - overlap,
                    start + 1
                )

            print(
                f"Page {page_number}: "
                f"{len(chunks)} chunks generated."
            )

            for chunk_index, chunk in enumerate(chunks):

                embedding = groq_service.create_embedding(
                    chunk
                )

                vector_service.add_embedding(
                    session_id=session_id,
                    text=chunk,
                    embedding=embedding,
                    metadata={
                        "type": "file",
                        "file_id": file_id,
                        "chunk_index": chunk_index,
                        "page_number": page_number
                    },
                    doc_id=(
                        f"file_{file_id}_page_{page_number}"
                        f"_chunk_{chunk_index}"
                    )
                )

        self._update_context_summary(db, session_id)

        print(
            f"File {file_id} indexed successfully."
        )

    # --------------------------------------------------
    # HYBRID SEARCH
    # --------------------------------------------------

    def _search_relevant_documents(
        self,
        session_id: int,
        query_embedding: List[float],
        top_k: int = 8,
        file_id: Optional[int] = None,
        query: str = "",
        db: Optional[Session] = None
    ) -> Dict:
        """
        Hybrid search:

        - Vector similarity.
        - Lexical matching.
        - Ranking across all selected files.

        If file_id is provided, search is restricted
        to that particular file.

        No arbitrary minimum score is applied.
        """

        empty_result = {
            "documents": [[]],
            "metadatas": [[]],
            "ids": [[]],
            "scores": [[]]
        }

        query_keywords = self._extract_keywords(query)

        # Retrieve all matching file chunks.
        # Requires vector_service to support top_k=0.
        initial_results = vector_service.search_similar(
            session_id=session_id,
            query_embedding=query_embedding,
            top_k=0,
            filter_type="file",
            filter_file_id=file_id
        )

        documents = initial_results.get(
            "documents", [[]]
        )[0]

        metadatas = initial_results.get(
            "metadatas", [[]]
        )[0]

        ids = initial_results.get(
            "ids", [[]]
        )[0]

        scores = initial_results.get(
            "scores", [[]]
        )[0]

        if not documents or not metadatas or not scores:
            print("No document chunks found.")
            return empty_result

        # ----------------------------------------------
        # GET FILE NAMES
        # ----------------------------------------------

        filenames = {}

        if db is not None:

            file_ids = {
                metadata.get("file_id")
                for metadata in metadatas
                if metadata.get("file_id") is not None
            }

            for current_file_id in file_ids:

                try:

                    uploaded_file = db.query(
                        UploadedFile
                    ).filter(
                        UploadedFile.id == int(current_file_id)
                    ).first()

                    if uploaded_file:
                        filenames[current_file_id] = (
                            uploaded_file.filename
                        )

                except (ValueError, TypeError):
                    continue

        # ----------------------------------------------
        # CALCULATE HYBRID SCORES
        # ----------------------------------------------

        ranked_chunks = []

        for index, (doc, metadata, score) in enumerate(
            zip(documents, metadatas, scores)
        ):

            current_file_id = metadata.get("file_id")

            if current_file_id is None:
                continue

            if (
                file_id is not None
                and str(current_file_id) != str(file_id)
            ):
                continue

            try:
                vector_score = float(score)

            except (ValueError, TypeError):
                continue

            content_score = self._calculate_lexical_score(
                query_keywords,
                doc
            )

            # The filename does not influence the score.
            hybrid_score = (
                0.65 * vector_score
                + 0.35 * content_score
            )

            chunk_id = (
                ids[index] if index < len(ids) else None
            )

            ranked_chunks.append({
                "document": doc,
                "metadata": metadata,
                "id": chunk_id,
                "vector_score": vector_score,
                "content_score": content_score,
                "hybrid_score": hybrid_score
            })

        if not ranked_chunks:
            print("No valid document chunks found.")
            return empty_result

        # ----------------------------------------------
        # SORT ALL FILES TOGETHER
        # ----------------------------------------------

        ranked_chunks.sort(
            key=lambda item: item["hybrid_score"],
            reverse=True
        )

        selected_chunks = ranked_chunks[:max(0, top_k)]

        # ----------------------------------------------
        # DEBUG LOGS
        # ----------------------------------------------

        print("\n========== RAG SEARCH RESULTS ==========")

        print(f"Query: {query}")
        print(f"Query keywords: {query_keywords}")
        print(f"Total matching chunks: {len(ranked_chunks)}")

        for item in selected_chunks:

            metadata = item["metadata"]

            current_file_id = metadata.get("file_id")

            print(
                f"File: {filenames.get(current_file_id, 'Unknown')} | "
                f"File ID: {current_file_id} | "
                f"Page: {metadata.get('page_number')} | "
                f"Vector: {item['vector_score']:.4f} | "
                f"Lexical: {item['content_score']:.4f} | "
                f"Hybrid: {item['hybrid_score']:.4f}"
            )

        print("========================================\n")

        return {
            "documents": [
                [item["document"] for item in selected_chunks]
            ],
            "metadatas": [
                [item["metadata"] for item in selected_chunks]
            ],
            "ids": [
                [item["id"] for item in selected_chunks]
            ],
            "scores": [
                [item["vector_score"] for item in selected_chunks]
            ]
        }

    # --------------------------------------------------
    # RETRIEVE CONTEXT
    # --------------------------------------------------

    def retrieve_context(
        self,
        session_id: int,
        query: str,
        top_k: int = 8,
        file_id: Optional[int] = None
    ) -> str:
        """Retrieve relevant document passages."""

        query_embedding = groq_service.create_embedding(
            query
        )

        results = self._search_relevant_documents(
            session_id=session_id,
            query_embedding=query_embedding,
            top_k=top_k,
            file_id=file_id,
            query=query
        )

        documents = results.get(
            "documents", [[]]
        )[0]

        metadatas = results.get(
            "metadatas", [[]]
        )[0]

        context_parts = []

        for doc, metadata in zip(documents, metadatas):

            page_number = metadata.get("page_number")

            if page_number is None:
                continue

            context_parts.append(
                f"[Page {page_number}]: {doc}"
            )

        return "\n\n".join(context_parts)

    # --------------------------------------------------
    # RETRIEVE CONTEXT WITH SOURCES
    # --------------------------------------------------

    def retrieve_context_with_sources(
        self,
        db: Session,
        session_id: int,
        query: str,
        top_k: int = 8,
        file_id: Optional[int] = None
    ) -> Dict:
        """
        Retrieve relevant passages with their sources.

        Each unique file/page combination receives
        a source identifier: S1, S2, S3, etc.
        """

        query_embedding = groq_service.create_embedding(
            query
        )

        results = self._search_relevant_documents(
            session_id=session_id,
            query_embedding=query_embedding,
            top_k=top_k,
            file_id=file_id,
            query=query,
            db=db
        )

        documents = results.get(
            "documents", [[]]
        )[0]

        metadatas = results.get(
            "metadatas", [[]]
        )[0]

        context_parts = []
        sources = []

        source_ids = {}
        uploaded_files_cache = {}

        for doc, metadata in zip(documents, metadatas):

            if metadata.get("type") != "file":
                continue

            current_file_id = metadata.get("file_id")
            page_number = metadata.get("page_number")

            if current_file_id is None or page_number is None:
                continue

            # Retrieve file information only once.
            if current_file_id not in uploaded_files_cache:

                uploaded_file = db.query(
                    UploadedFile
                ).filter(
                    UploadedFile.id == current_file_id
                ).first()

                uploaded_files_cache[current_file_id] = (
                    uploaded_file
                )

            uploaded_file = uploaded_files_cache[
                current_file_id
            ]

            if uploaded_file is None:
                continue

            # One source per file/page combination.
            source_key = (
                current_file_id,
                page_number
            )

            if source_key not in source_ids:

                source_label = f"S{len(sources) + 1}"

                source_ids[source_key] = source_label

                sources.append({
                    "source_id": source_label,
                    "file_id": current_file_id,
                    "filename": uploaded_file.filename,
                    "page_number": page_number
                })

            source_label = source_ids[source_key]

            context_parts.append(
                f"[{source_label}] "
                f"(Fichier : {uploaded_file.filename} | "
                f"Page : {page_number})\n"
                f"{doc}"
            )

        return {
            "context": "\n\n".join(context_parts),
            "sources": sources
        }

    # --------------------------------------------------
    # UPDATE SESSION CONTEXT
    # --------------------------------------------------

    def _update_context_summary(
        self,
        db: Session,
        session_id: int
    ):
        """Update the session context state."""

        context = db.query(
            EnhancedContext
        ).filter(
            EnhancedContext.chat_session_id == session_id
        ).first()

        if not context:

            context = EnhancedContext(
                chat_session_id=session_id,
                summary_state="Context initialized"
            )

            db.add(context)

        else:

            context.summary_state = (
                f"Updated at {context.last_updated}"
            )

        db.commit()


# --------------------------------------------------
# GLOBAL INSTANCE
# --------------------------------------------------

context_engine = ContextEngine()

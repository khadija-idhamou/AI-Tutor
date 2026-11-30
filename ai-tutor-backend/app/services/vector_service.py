
import json
import os
from typing import List, Dict, Optional

import numpy as np
from sklearn.metrics.pairwise import cosine_similarity

from app.core.config import settings


class SimpleVectorStore:
    """
    JSON-based vector database.

    Stores:
    - Document chunks
    - Embeddings
    - Metadata
    - Document IDs
    """

    def __init__(self, session_id: int):
        self.session_id = session_id

        self.data_file = os.path.join(
            settings.CHROMA_PERSIST_DIR,
            f"session_{session_id}.json"
        )

        self.vectors = []
        self.documents = []
        self.metadatas = []
        self.ids = []

        self._load()

    def _load(self):
        """Load vectors from the JSON file."""

        os.makedirs(
            settings.CHROMA_PERSIST_DIR,
            exist_ok=True
        )

        if not os.path.exists(self.data_file):
            return

        try:
            with open(
                self.data_file,
                "r",
                encoding="utf-8"
            ) as file:
                data = json.load(file)

            self.vectors = data.get("vectors", [])
            self.documents = data.get("documents", [])
            self.metadatas = data.get("metadatas", [])
            self.ids = data.get("ids", [])

            # Check data consistency
            lengths = {
                len(self.vectors),
                len(self.documents),
                len(self.metadatas),
                len(self.ids)
            }

            if len(lengths) != 1:
                raise ValueError(
                    "Vector database contains inconsistent data."
                )

            print(
                f"Loaded {len(self.vectors)} vectors "
                f"for session {self.session_id}"
            )

        except Exception as e:
            print(f"Error loading vector database: {e}")
            raise

    def _save(self):
        """Persist vectors to JSON."""

        os.makedirs(
            settings.CHROMA_PERSIST_DIR,
            exist_ok=True
        )

        temporary_file = self.data_file + ".tmp"

        try:
            data = {
                "vectors": self.vectors,
                "documents": self.documents,
                "metadatas": self.metadatas,
                "ids": self.ids
            }

            with open(
                temporary_file,
                "w",
                encoding="utf-8"
            ) as file:
                json.dump(
                    data,
                    file,
                    ensure_ascii=False
                )

            os.replace(
                temporary_file,
                self.data_file
            )

        except Exception as e:
            print(f"Error saving vector database: {e}")
            raise

    def add(
        self,
        documents: List[str],
        embeddings: List[List[float]],
        metadatas: List[Dict],
        ids: List[str]
    ):
        """Add or update document embeddings."""

        if not (
            len(documents)
            == len(embeddings)
            == len(metadatas)
            == len(ids)
        ):
            raise ValueError(
                "Documents, embeddings, metadata and IDs "
                "must have the same length."
            )

        for document, embedding, metadata, doc_id in zip(
            documents,
            embeddings,
            metadatas,
            ids
        ):

            vector = np.asarray(
                embedding,
                dtype=float
            )

            if vector.ndim != 1 or vector.size == 0:
                raise ValueError(
                    f"Invalid embedding for document {doc_id}"
                )

            if not np.all(np.isfinite(vector)):
                raise ValueError(
                    f"Embedding contains invalid values: {doc_id}"
                )

            # Normalize vector
            norm = np.linalg.norm(vector)

            if norm == 0:
                raise ValueError(
                    f"Embedding has zero norm: {doc_id}"
                )

            vector = vector / norm
            vector = vector.tolist()

            if self.vectors and len(vector) != len(self.vectors[0]):
                raise ValueError(
                    "Embedding dimension does not match "
                    "the existing vector database."
                )

            if doc_id in self.ids:
                index = self.ids.index(doc_id)

                self.documents[index] = document
                self.vectors[index] = vector
                self.metadatas[index] = metadata

            else:
                self.documents.append(document)
                self.vectors.append(vector)
                self.metadatas.append(metadata)
                self.ids.append(doc_id)

        self._save()

        print(
            f"Stored {len(documents)} chunks "
            f"for session {self.session_id}"
        )

    def query(
        self,
        query_embeddings: List[List[float]],
        n_results: int = 5,
        filter_type: Optional[str] = None,
        filter_file_id: Optional[int] = None
    ) -> Dict[str, List]:
        """
        Search using cosine similarity.

        n_results <= 0 means retrieve all matching chunks.
        """

        empty_result = {
            "documents": [[]],
            "metadatas": [[]],
            "ids": [[]],
            "scores": [[]]
        }

        if not self.vectors:
            return empty_result

        try:
            query_vector = np.asarray(
                query_embeddings,
                dtype=float
            )

            if query_vector.ndim == 2:
                if query_vector.shape[0] != 1:
                    raise ValueError(
                        "Only one query embedding is supported."
                    )

                query_vector = query_vector[0]

            if query_vector.ndim != 1:
                raise ValueError("Invalid query embedding shape.")

            if not np.all(np.isfinite(query_vector)):
                raise ValueError("Query embedding contains invalid values.")

            query_norm = np.linalg.norm(query_vector)

            if query_norm == 0:
                raise ValueError("Query embedding has zero norm.")

            query_vector = query_vector / query_norm

            filtered_indices = []

            for index, metadata in enumerate(self.metadatas):

                if filter_type is not None:
                    if metadata.get("type") != filter_type:
                        continue

                if filter_file_id is not None:
                    try:
                        stored_file_id = int(
                            metadata.get("file_id", -1)
                        )
                    except (ValueError, TypeError):
                        continue

                    if stored_file_id != int(filter_file_id):
                        continue

                filtered_indices.append(index)

            if not filtered_indices:
                return empty_result

            filtered_vectors = np.asarray(
                [
                    self.vectors[index]
                    for index in filtered_indices
                ],
                dtype=float
            )

            if query_vector.shape[0] != filtered_vectors.shape[1]:
                raise ValueError(
                    "Query embedding dimension does not match "
                    "stored embedding dimensions. "
                    "Reindex the documents using the same model."
                )

            similarities = cosine_similarity(
                query_vector.reshape(1, -1),
                filtered_vectors
            )[0]

            # Sort all matching chunks by similarity
            sorted_positions = np.argsort(
                similarities
            )[::-1]

            # n_results <= 0 retrieves all matching chunks
            if n_results > 0:
                sorted_positions = sorted_positions[:n_results]

            selected_indices = [
                filtered_indices[position]
                for position in sorted_positions
            ]

            return {
                "documents": [
                    [self.documents[i] for i in selected_indices]
                ],
                "metadatas": [
                    [self.metadatas[i] for i in selected_indices]
                ],
                "ids": [
                    [self.ids[i] for i in selected_indices]
                ],
                "scores": [
                    [
                        float(similarities[position])
                        for position in sorted_positions
                    ]
                ]
            }

        except Exception as e:
            print(f"Vector search error: {e}")
            raise


class VectorService:
    """Manage JSON vector stores by chat session."""

    def __init__(self):
        self.stores = {}

        print("VectorService initialized: JSON storage mode")

    def get_or_create_collection(
        self,
        session_id: int
    ) -> SimpleVectorStore:

        if session_id not in self.stores:
            self.stores[session_id] = SimpleVectorStore(
                session_id
            )

        return self.stores[session_id]

    def add_embedding(
        self,
        session_id: int,
        text: str,
        embedding: List[float],
        metadata: Dict,
        doc_id: str
    ):
        """Store one document chunk."""

        collection = self.get_or_create_collection(
            session_id
        )

        collection.add(
            documents=[text],
            embeddings=[embedding],
            metadatas=[metadata],
            ids=[doc_id]
        )

    def search_similar(
        self,
        session_id: int,
        query_embedding: List[float],
        top_k: int = 3,
        filter_type: Optional[str] = None,
        filter_file_id: Optional[int] = None
    ) -> Dict[str, List]:
        """Search similar document chunks."""

        collection = self.get_or_create_collection(
            session_id
        )

        return collection.query(
            query_embeddings=[query_embedding],
            n_results=top_k,
            filter_type=filter_type,
            filter_file_id=filter_file_id
        )


# Global instance
vector_service = VectorService()

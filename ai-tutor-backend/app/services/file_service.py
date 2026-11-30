
import os
import fitz

from typing import Tuple
from fastapi import UploadFile
from app.core.config import settings


class FileService:

    def __init__(self):
        os.makedirs(settings.UPLOAD_DIR, exist_ok=True)

    def save_file(self, file: UploadFile, session_id: int) -> Tuple[str, int]:

        session_dir = os.path.join(settings.UPLOAD_DIR, str(session_id))
        os.makedirs(session_dir, exist_ok=True)

        file_path = os.path.join(session_dir, file.filename)

        with open(file_path, "wb") as f:
            content = file.file.read()
            f.write(content)
            file_size = len(content)

        return file_path, file_size

    def extract_pages(self, file_path: str, file_type: str):

        if file_type.lower() == "pdf":
            return self._extract_pdf_pages(file_path)

        elif file_type.lower() in ["txt", "md"]:

            try:
                with open(file_path, "r", encoding="utf-8") as f:
                    text = f.read()

                return [{
                    "page_number": None,
                    "text": text
                }]

            except Exception as e:
                print(f"File extraction error: {e}")
                return []

        return []

    def _extract_pdf_pages(self, file_path: str):

        pages = []

        try:
            with fitz.open(file_path) as pdf:

                print(f"PDF: {len(pdf)} pages")

                for index, page in enumerate(pdf):

                    page_text = page.get_text("text")

                    if page_text.strip():
                        pages.append({
                            "page_number": index + 1,
                            "text": page_text
                        })

                print(f"Extracted {len(pages)} pages")

            return pages

        except Exception as e:
            print(f"PDF extraction error: {e}")
            return []

    def extract_text(self, file_path: str, file_type: str) -> str:

        pages = self.extract_pages(file_path, file_type)

        return "\n".join(
            page["text"] for page in pages
        )


file_service = FileService()

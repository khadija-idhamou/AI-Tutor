
from typing import Literal
from pydantic import BaseModel

class SummaryRequest(BaseModel):
    length: Literal["short", "medium", "detailed"]
    style: Literal["paragraph", "bullet_points", "faq"]

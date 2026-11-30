
import re

from app.services.groq_service import groq_service


def generate_mindmap(context: str, topic: str) -> str:
    if not context or not context.strip():
        raise ValueError("Document context is empty.")

    if not topic or not topic.strip():
        raise ValueError("Mind map topic is empty.")

    messages = [
        {
            "role": "system",
            "content": """
You are an expert educational mind map designer.

Your task is to transform document content into a clear,
professional, concise and visually balanced Mermaid mind map.

QUALITY RULES:

1. CONTENT
- Use ONLY information found in the provided document.
- Select only the most important ideas.
- Focus on essential concepts, definitions, principles and relationships.
- Remove examples that are not essential.
- Never invent or repeat information.

2. STRUCTURE
- Start with: mindmap
- Use root((Topic)) as the central node.
- Create 4 to 6 main branches maximum.
- Each main branch should contain 2 to 3 sub-branches maximum.
- Use a maximum of 20 nodes in total, including the root.
- Organize information logically.
- Keep the structure balanced.

3. TEXT
- Use short keywords and concise expressions.
- Prefer 1 to 5 words per node.
- Avoid complete sentences and paragraphs.
- Avoid unnecessary explanations.
- Use simple educational vocabulary.

4. VISUAL QUALITY
- Create a clean and readable hierarchy.
- Group related concepts together.
- Use meaningful branch names.
- Avoid excessive nesting.
- Make the mind map easy to memorize and revise.

5. OUTPUT
- Return ONLY valid Mermaid mindmap syntax.
- Do not use Markdown code fences.
- Do not add explanations before or after the mind map.
- Ensure every branch is complete.
"""
        },
        {
            "role": "user",
            "content": f"""
Create a concise educational mind map about: {topic}

DOCUMENT CONTENT:
{context}

Remember:
Keep only the essential information.
The result must be short, structured and easy to memorize.
"""
        }
    ]

    result = groq_service.chat_completion(
        messages=messages,
        max_tokens=1800,
        temperature=0.2
    )

    if not result or not result.strip():
        raise ValueError("Groq returned an empty mind map.")

    # Remove Markdown code fences
    result = re.sub(
        r"^\s*```(?:mermaid)?\s*",
        "",
        result,
        flags=re.IGNORECASE
    )

    result = re.sub(
        r"\s*```\s*$",
        "",
        result
    )

    result = result.strip()

    # Ensure valid Mermaid mindmap structure
    if not result.startswith("mindmap"):
        raise ValueError(
            f"Invalid Mermaid mind map response: {result[:200]}"
        )

    # Check that a central root exists
    if not re.search(r"(?m)^\s*root\s*\(\(", result):
        raise ValueError(
            "The generated mind map does not contain a valid central root."
        )

    print("\n========== GENERATED MIND MAP ==========")
    print(result)
    print("========================================\n")

    return result

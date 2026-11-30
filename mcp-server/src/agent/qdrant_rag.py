"""LangChain + Qdrant RAG Document Analyzer with strict server-side company isolation."""
from __future__ import annotations

import io
import uuid
from typing import Any, Dict, List, Optional

from langchain_text_splitters import RecursiveCharacterTextSplitter
from qdrant_client import QdrantClient
from qdrant_client.http import models as qmodels

from src.agent.llm_factory import ProviderConfig, create_embeddings
from src.hr_mcp.config import Settings


class QdrantRagEngine:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._collection = settings.qdrant_collection
        self._client = QdrantClient(
            url=settings.qdrant_url,
            api_key=settings.qdrant_api_key or None,
            timeout=15.0,
        )

    def _ensure_collection(self, vector_size: int) -> None:
        existing = [c.name for c in self._client.get_collections().collections]
        if self._collection not in existing:
            self._client.create_collection(
                collection_name=self._collection,
                vectors_config=qmodels.VectorParams(size=vector_size, distance=qmodels.Distance.COSINE),
            )

    @staticmethod
    def extract_text(raw_bytes: bytes, file_ext: str) -> List[Dict[str, Any]]:
        """Extract page-annotated text from PDF, DOCX, TXT, or CSV."""
        ext = (file_ext or "").lower().lstrip(".")
        pages: List[Dict[str, Any]] = []

        if ext == "pdf":
            from pypdf import PdfReader

            reader = PdfReader(io.BytesIO(raw_bytes))
            for idx, page in enumerate(reader.pages, start=1):
                txt = (page.extract_text() or "").strip()
                if txt:
                    pages.append({"page": idx, "text": txt})
            return pages

        if ext == "docx":
            import docx

            document = docx.Document(io.BytesIO(raw_bytes))
            text = "\n".join(p.text.strip() for p in document.paragraphs if p.text.strip())
            if text:
                pages.append({"page": 1, "text": text})
            return pages

        # TXT / CSV / Markdown
        text = raw_bytes.decode("utf-8", errors="ignore").strip()
        if text:
            pages.append({"page": 1, "text": text})
        return pages

    def index_document(
        self,
        *,
        document_id: str,
        title: str,
        category: str,
        company_id: Optional[str],
        department_id: Optional[str],
        raw_bytes: bytes,
        file_ext: str,
        cfg: ProviderConfig,
    ) -> int:
        pages = self.extract_text(raw_bytes, file_ext)
        if not pages:
            return 0

        splitter = RecursiveCharacterTextSplitter(chunk_size=900, chunk_overlap=140)
        chunks: List[Dict[str, Any]] = []
        for p in pages:
            for chunk_text in splitter.split_text(p["text"]):
                chunks.append({"page": p["page"], "text": chunk_text})

        embeddings_model = create_embeddings(cfg)
        vectors = embeddings_model.embed_documents([c["text"] for c in chunks])
        if not vectors:
            return 0

        self._ensure_collection(len(vectors[0]))

        # Remove previous vectors for this documentId so re-indexing stays idempotent
        self._client.delete(
            collection_name=self._collection,
            points_selector=qmodels.FilterSelector(
                filter=qmodels.Filter(
                    must=[qmodels.FieldCondition(key="document_id", match=qmodels.MatchValue(value=document_id))]
                )
            ),
        )

        points = [
            qmodels.PointStruct(
                id=str(uuid.uuid5(uuid.NAMESPACE_DNS, f"{document_id}:{i}")),
                vector=vec,
                payload={
                    "document_id": document_id,
                    "title": title,
                    "category": category,
                    "company_id": company_id or "global",
                    "department_id": department_id or "",
                    "page": chunks[i]["page"],
                    "text": chunks[i]["text"],
                },
            )
            for i, vec in enumerate(vectors)
        ]

        self._client.upsert(collection_name=self._collection, points=points)
        return len(points)

    def search_documents(
        self,
        *,
        query: str,
        allowed_company_ids: Optional[List[str]],
        cfg: ProviderConfig,
        top_k: int = 5,
    ) -> List[Dict[str, Any]]:
        """Vector search strictly filtered by server-verified allowed_company_ids (OWASP LLM08)."""
        embeddings_model = create_embeddings(cfg)
        query_vector = embeddings_model.embed_query(query)

        query_filter: Optional[qmodels.Filter] = None
        if allowed_company_ids is not None:
            # Always include "global" corporate docs + allowed company subtree
            match_values = list({*allowed_company_ids, "global"})
            query_filter = qmodels.Filter(
                must=[qmodels.FieldCondition(key="company_id", match=qmodels.MatchAny(any=match_values))]
            )

        try:
            hits = self._client.search(
                collection_name=self._collection,
                query_vector=query_vector,
                query_filter=query_filter,
                limit=top_k,
                with_payload=True,
            )
        except Exception:
            return []

        results: List[Dict[str, Any]] = []
        for h in hits:
            p = h.payload or {}
            results.append(
                {
                    "document_id": str(p.get("document_id", "")),
                    "title": str(p.get("title", "Document")),
                    "category": str(p.get("category", "OTHER")),
                    "page": int(p.get("page", 1)),
                    "score": round(float(h.score), 3),
                    "text": str(p.get("text", "")),
                }
            )
        return results

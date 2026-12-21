"""Lightweight bilingual TF-IDF/BM25-style inverted-index search for ClimateCraft."""

from collections import defaultdict
from functools import lru_cache
import math
import re

from ai_chatbot.knowledge_base.loader import load_knowledge_base

_TOKEN_RE = re.compile(r"[a-z0-9]+|[\u0980-\u09FF]+")
_BENGALI_RE = re.compile(r"[\u0980-\u09FF]")

_EN_STOPWORDS = frozenset({
    "a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "does",
    "for", "from", "how", "i", "in", "is", "it", "me", "my", "of", "on",
    "or", "should", "take", "that", "the", "this", "to", "what", "when",
    "where", "which", "who", "why", "with", "you", "your",
})

_BN_SUFFIXES = ("গুলোর", "গুলির", "গুলো", "গুলি", "দের", "কে", "তে", "ের", "য়", "র", "ে")


def _normalize_token(token):
    if _BENGALI_RE.match(token):
        for suf in _BN_SUFFIXES:
            if len(token) > len(suf) + 2 and token.endswith(suf):
                return token[: -len(suf)]
        return token
    if len(token) > 4 and token.endswith("ing"):
        return token[:-3]
    if len(token) > 4 and token.endswith("ed"):
        return token[:-2]
    if len(token) > 3 and token.endswith("s") and not token.endswith("ss"):
        return token[:-1]
    return token


def tokenize(text):
    """Extract normalized English and Bengali tokens from text."""
    if not text:
        return []
    tokens = []
    for raw in _TOKEN_RE.findall(text.lower()):
        if raw in _EN_STOPWORDS:
            continue
        norm = _normalize_token(raw)
        if norm and norm not in _EN_STOPWORDS:
            tokens.append(norm)
    return tokens


def detect_query_language(query):
    return "bn" if _BENGALI_RE.search(query or "") else "en"


@lru_cache(maxsize=1)
def _build_index():
    records = load_knowledge_base()
    n_docs = len(records)
    postings = defaultdict(dict)  # term -> {doc_idx: weighted_tf}
    doc_norms = [0.0] * n_docs

    for idx, rec in enumerate(records):
        field_weights = (
            (rec.get("question", ""), 3.2),
            (rec.get("topic", ""), 2.6),
            (" ".join(rec.get("keywords", [])), 2.5),
            (rec.get("region", ""), 1.4),
            (rec.get("answer", ""), 1.0),
        )
        tf_map = defaultdict(float)
        for text, weight in field_weights:
            for tok in tokenize(text):
                tf_map[tok] += weight

        norm_sq = 0.0
        for tok, w_tf in tf_map.items():
            postings[tok][idx] = w_tf
            norm_sq += w_tf * w_tf
        doc_norms[idx] = math.sqrt(norm_sq) if norm_sq > 0 else 1.0

    idf = {
        tok: math.log((n_docs + 1.0) / (len(doc_map) + 1.0)) + 1.0
        for tok, doc_map in postings.items()
    }
    return records, dict(postings), idf, doc_norms


def search_knowledge(query, top_k=5, language=None):
    """
    Search the cached knowledge base and return top_k deduplicated records
    ranked by weighted TF-IDF relevance and language match.
    """
    query = (query or "").strip()
    if not query or top_k <= 0:
        return []

    q_tokens = tokenize(query)
    if not q_tokens:
        return []

    target_lang = language or detect_query_language(query)
    records, postings, idf, doc_norms = _build_index()
    if not records:
        return []

    scores = defaultdict(float)
    q_unique = set(q_tokens)
    for tok in q_unique:
        doc_map = postings.get(tok)
        if not doc_map:
            continue
        tok_idf = idf[tok]
        for idx, w_tf in doc_map.items():
            scores[idx] += w_tf * tok_idf

    if not scores:
        return []

    ranked = []
    for idx, raw_score in scores.items():
        rec = records[idx]
        norm_score = raw_score / (doc_norms[idx] ** 0.5)
        if rec.get("language") == target_lang:
            norm_score *= 1.35
        ranked.append((norm_score, idx, rec))

    ranked.sort(key=lambda item: item[0], reverse=True)

    results = []
    seen_answers = set()
    for score, _, rec in ranked:
        ans_key = rec.get("answer", "")[:120].strip().lower()
        if ans_key in seen_answers:
            continue
        seen_answers.add(ans_key)
        item = dict(rec)
        item["relevance_score"] = round(score, 4)
        results.append(item)
        if len(results) >= top_k:
            break

    return results


def format_retrieved_context(records, max_chars=2400):
    """Format retrieved knowledge records concisely for Gemini systemInstruction."""
    if not records:
        return ""
    lines = []
    total = 0
    for rec in records:
        entry = (
            f"[{rec.get('id')}] ({rec.get('topic')}) "
            f"Q: {rec.get('question')} "
            f"A: {rec.get('answer')} "
            f"[Source: {rec.get('source')}]"
        )
        if total + len(entry) > max_chars and lines:
            break
        lines.append(entry)
        total += len(entry) + 1
    return "\n".join(lines)

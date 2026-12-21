"""Cached loader and intent matcher for ClimateCraft's conversational dataset."""

from functools import lru_cache
import json
from pathlib import Path
import re

from ai_chatbot.knowledge_base.loader import DATA_DIR

CONVERSATION_FILE = DATA_DIR / "conversation.jsonl"
_PUNCT_RE = re.compile(r"[^\w\s\u0980-\u09FF]", re.UNICODE)
_SPACE_RE = re.compile(r"\s+")


def normalize_utterance(text):
    """Lowercase, strip punctuation, and collapse whitespace for matching."""
    cleaned = _PUNCT_RE.sub(" ", (text or "").strip().lower())
    return _SPACE_RE.sub(" ", cleaned).strip()


@lru_cache(maxsize=1)
def load_conversational_dataset():
    """Load all records from conversation.jsonl once and cache them in memory."""
    if not CONVERSATION_FILE.exists():
        return ()
    records = []
    with CONVERSATION_FILE.open("r", encoding="utf-8") as fh:
        for line_num, raw_line in enumerate(fh, 1):
            line = raw_line.strip()
            if not line:
                continue
            try:
                rec = json.loads(line)
            except json.JSONDecodeError as exc:
                raise ValueError(f"Invalid JSON in conversation.jsonl:{line_num}: {exc}") from exc
            records.append(rec)
    return tuple(records)


@lru_cache(maxsize=1)
def _build_conversation_index():
    records = load_conversational_dataset()
    exact_map = {}
    token_entries = []
    for rec in records:
        norm = normalize_utterance(rec.get("utterance", ""))
        if not norm:
            continue
        exact_map[norm] = rec
        tokens = frozenset(norm.split())
        if tokens:
            token_entries.append((tokens, rec))
    return exact_map, token_entries


def match_conversational_intent(query, min_jaccard=0.5):
    """
    Match a user query against the conversational dataset.
    Returns a dict with id, category, intent, language, response, and confidence, or None.
    """
    norm_q = normalize_utterance(query)
    if not norm_q:
        return None

    exact_map, token_entries = _build_conversation_index()
    if norm_q in exact_map:
        rec = dict(exact_map[norm_q])
        rec["confidence"] = 1.0
        return rec

    q_tokens = frozenset(norm_q.split())
    if not q_tokens or len(q_tokens) > 6:
        return None

    best_score = 0.0
    best_rec = None
    for utt_tokens, rec in token_entries:
        union_len = len(q_tokens | utt_tokens)
        if union_len == 0:
            continue
        jaccard = len(q_tokens & utt_tokens) / union_len
        if len(q_tokens) <= 5 and len(utt_tokens) >= 2 and utt_tokens.issubset(q_tokens):
            jaccard = max(jaccard, 0.85)
        if jaccard > best_score:
            best_score = jaccard
            best_rec = rec

    if best_rec is not None and best_score >= min_jaccard:
        result = dict(best_rec)
        result["confidence"] = round(best_score, 4)
        return result
    return None


def get_conversational_stats():
    """Return total, category-wise, and language-wise counts for conversation.jsonl."""
    records = load_conversational_dataset()
    by_category = {}
    by_language = {}
    for rec in records:
        cat = rec.get("category", "unknown")
        lang = rec.get("language", "unknown")
        by_category[cat] = by_category.get(cat, 0) + 1
        by_language[lang] = by_language.get(lang, 0) + 1
    return {
        "total": len(records),
        "by_category": dict(sorted(by_category.items())),
        "by_language": dict(sorted(by_language.items())),
    }

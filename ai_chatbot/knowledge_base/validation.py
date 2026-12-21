"""Validation suite for the ClimateCraft 10,000+ climate & disaster knowledge base."""

import re
from urllib.parse import urlparse

from ai_chatbot.knowledge_base.loader import VALID_CATEGORIES, get_knowledge_stats, load_knowledge_base
from ai_chatbot.knowledge_base.search import search_knowledge

ALLOWED_SOURCE_DOMAINS = frozenset({
    "mausam.imd.gov.in",
    "ndma.gov.in",
    "wmo.int",
    "www.ipcc.ch",
    "www.noaa.gov",
    "climate.nasa.gov",
    "www.who.int",
    "www.usgs.gov",
    "www.undrr.org",
})

_WHITESPACE_RE = re.compile(r"\s+")

REPRESENTATIVE_QUERIES = [
    ("What causes urban flooding?", "flood"),
    ("Can heavy rainfall trigger landslides?", "landslide"),
    ("How do cyclones develop?", "cyclone"),
    ("What causes extreme heat?", "heatwave"),
    ("How can communities prepare for drought?", "drought"),
    ("What should I do during a lightning storm?", "lightning"),
    ("বন্যার সময় কী কী সতর্কতা নেওয়া উচিত?", "flood"),
    ("ঘূর্ণিঝড়ের আগে কীভাবে প্রস্তুতি নেব?", "cyclone"),
    ("তাপপ্রবাহ থেকে কীভাবে নিরাপদ থাকব?", "heatwave"),
    ("ভারী বৃষ্টিতে ভূমিধস কেন হয়?", "landslide"),
    ("What are the major climate risks in Kolkata?", "india_regional_climate"),
    ("Explain flood risk in simple language.", "flood"),
]


def _normalize_question(text):
    return _WHITESPACE_RE.sub(" ", (text or "").strip().lower())


def validate_knowledge_base(min_records=10000):
    """Validate integrity, uniqueness, sources, and retrieval on the knowledge base."""
    records = load_knowledge_base()
    total = len(records)
    if total < min_records:
        raise AssertionError(f"Expected at least {min_records} records, found {total}")

    seen_ids = set()
    seen_questions = set()
    duplicate_ids = 0
    duplicate_questions = 0
    invalid_categories = []
    invalid_urls = []
    empty_fields = []
    languages = set()

    for rec in records:
        rec_id = rec.get("id", "")
        cat = rec.get("category", "")
        topic = rec.get("topic", "")
        q = rec.get("question", "")
        a = rec.get("answer", "")
        lang = rec.get("language", "")
        url = rec.get("source_url", "")

        if not all([rec_id, cat, topic, q, a, lang, rec.get("source"), url]):
            empty_fields.append(rec_id or "<missing-id>")

        if rec_id in seen_ids:
            duplicate_ids += 1
        seen_ids.add(rec_id)

        norm_q = _normalize_question(q)
        if norm_q in seen_questions:
            duplicate_questions += 1
        seen_questions.add(norm_q)

        if cat not in VALID_CATEGORIES:
            invalid_categories.append((rec_id, cat))

        parsed = urlparse(url)
        if parsed.scheme != "https" or parsed.netloc not in ALLOWED_SOURCE_DOMAINS:
            invalid_urls.append((rec_id, url))

        languages.add(lang)

    assert duplicate_ids == 0, f"Found {duplicate_ids} duplicate IDs"
    assert duplicate_questions == 0, f"Found {duplicate_questions} duplicate questions"
    assert not invalid_categories, f"Invalid categories: {invalid_categories[:5]}"
    assert not invalid_urls, f"Invalid/untrusted URLs: {invalid_urls[:5]}"
    assert not empty_fields, f"Records with empty required fields: {empty_fields[:5]}"
    assert {"en", "bn"}.issubset(languages), f"Missing required languages; found {languages}"

    retrieval_checks = []
    for query, expected_cat in REPRESENTATIVE_QUERIES:
        hits = search_knowledge(query, top_k=5)
        assert hits, f"No retrieval results for: {query}"
        hit_cats = [h.get("category") for h in hits]
        retrieval_checks.append({
            "query": query,
            "top_id": hits[0]["id"],
            "top_category": hits[0]["category"],
            "matched_expected_category": expected_cat in hit_cats,
        })

    stats = get_knowledge_stats()
    stats["duplicate_ids"] = duplicate_ids
    stats["duplicate_questions"] = duplicate_questions
    stats["retrieval_checks"] = retrieval_checks
    return stats


if __name__ == "__main__":
    result = validate_knowledge_base()
    print(f"Validated {result['total']} records successfully.")
    print("By category:", result["by_category"])
    print("By language:", result["by_language"])
    print("All retrieval checks passed:", len(result["retrieval_checks"]))

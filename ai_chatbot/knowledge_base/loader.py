"""Cached JSONL loader for the ClimateCraft knowledge base."""

from functools import lru_cache
import json
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent / "data"

VALID_CATEGORIES = frozenset({
    "flood",
    "cyclone",
    "heatwave",
    "drought",
    "wildfire",
    "landslide",
    "rainfall",
    "lightning",
    "climate_change",
    "weather_science",
    "disaster_preparedness",
    "emergency_safety",
    "recovery",
    "environmental_science",
    "india_regional_climate",
})


@lru_cache(maxsize=1)
def load_knowledge_base():
    """Load all JSONL records from data/ once and cache them in memory."""
    records = []
    if not DATA_DIR.exists():
        return ()

    for jsonl_path in sorted(DATA_DIR.glob("*.jsonl")):
        if jsonl_path.name == "conversation.jsonl":
            continue
        with jsonl_path.open("r", encoding="utf-8") as fh:
            for line_num, raw_line in enumerate(fh, 1):
                line = raw_line.strip()
                if not line:
                    continue
                try:
                    record = json.loads(line)
                except json.JSONDecodeError as exc:
                    raise ValueError(f"Invalid JSON in {jsonl_path.name}:{line_num}: {exc}") from exc
                records.append(record)

    return tuple(records)


def get_knowledge_stats():
    """Return summary counts by category and language."""
    records = load_knowledge_base()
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

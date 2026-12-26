"""ClimateCraft AI Chatbot — Gemini + Knowledge-Base Orchestration Layer."""

import argparse
import logging
import os
import re
import time

import requests
from dotenv import load_dotenv
from flask import Flask, current_app, has_request_context, jsonify, request, session
from flask_cors import CORS

from ai_chatbot.knowledge_base import (
    format_retrieved_context,
    match_conversational_intent,
    search_knowledge,
)

load_dotenv()

logger = logging.getLogger("climatecraft.chatbot")

BOT_NAME = "ClimateBot"
GEMINI_MODEL = "gemini-3.5-flash-lite"
GEMINI_API_URL = (
    f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent"
)
GEMINI_TIMEOUT_SECONDS = 15
MAX_GEMINI_HISTORY_TURNS = 10
MAX_HISTORY_TEXT_LEN = 1000
SESSION_HISTORY_KEY = "chatbot_history"

_BENGALI_CHAR_RE = re.compile(r"[\u0980-\u09FF]")


def _is_bengali(text):
    return bool(_BENGALI_CHAR_RE.search(text or ""))


def _get_gemini_api_key():
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key or api_key.lower() == "your_gemini_api_key_here":
        return None
    return api_key


def _build_context_summary(context):
    """Format live ClimateCraft weather and 5-hazard risk data into a grounded summary."""
    if not context:
        return ""

    loc = context.get("location", {})
    risks = context.get("risks", {})
    wx = context.get("weather", {})

    def fmt(val):
        return f"{float(val):.3f}" if val is not None else "N/A"

    def level(val):
        if val is None:
            return "Unknown"
        v = float(val)
        if v <= 0.29:
            return "Low"
        if v <= 0.49:
            return "Moderate"
        if v <= 0.69:
            return "High"
        return "Critical"

    return (
        f"Location: {loc.get('city', '')}, {loc.get('state', '')}, {loc.get('country', '')}. "
        f"Current weather: {wx.get('temperature', 'N/A')}°C temperature, "
        f"{wx.get('humidity', 'N/A')}% humidity, "
        f"{wx.get('rainfall', 'N/A')} mm rainfall, "
        f"{wx.get('wind_speed', 'N/A')} km/h wind. "
        f"Risk scores — "
        f"Flood: {fmt(risks.get('flood_risk'))} ({level(risks.get('flood_risk'))}), "
        f"Heat: {fmt(risks.get('heat_risk'))} ({level(risks.get('heat_risk'))}), "
        f"Wildfire: {fmt(risks.get('wildfire_risk'))} ({level(risks.get('wildfire_risk'))}), "
        f"Cyclone: {fmt(risks.get('cyclone_risk'))} ({level(risks.get('cyclone_risk'))}), "
        f"Drought: {fmt(risks.get('drought_risk'))} ({level(risks.get('drought_risk'))})."
    )


def _build_system_instruction(context_summary="", retrieved_context="", conversational_intent=None):
    base_instruction = (
        "You are ClimateBot, the AI climate, weather, environmental, and disaster safety assistant "
        "for ClimateCraft (Understand. Predict. Protect.). "
        "Respond naturally to greetings, general conversation, follow-up questions, requests to simplify "
        "previous answers, and disaster-related questions. "
        "Always reply in the user's language (Bengali if the user writes in Bengali, English if in English).\n\n"
        "CRITICAL DATA-GROUNDING & SAFETY RULES:\n"
        "1. Never invent or guess live weather conditions, temperatures, rainfall, wind speeds, "
        "risk scores, alerts, or locations.\n"
        "2. Clearly distinguish general educational knowledge from live ClimateCraft analysis data.\n"
        "3. Prioritize human life safety: never advise walking/driving through floodwater or entering "
        "damaged buildings or unstable slopes, and recommend following official warnings.\n"
    )
    if context_summary:
        base_instruction += (
            "4. Active ClimateCraft analysis data (use ONLY these exact live metrics when referencing "
            "the user's current conditions):\n"
            + context_summary
            + "\n"
        )
    else:
        base_instruction += (
            "4. No live ClimateCraft location analysis is currently active. If the user asks about "
            "current weather or live risk scores, state clearly that no live analysis is loaded.\n"
        )
    if retrieved_context:
        base_instruction += (
            "\n[REFERENCE KNOWLEDGE BASE — GENERAL EDUCATIONAL CONTEXT ONLY, NOT LIVE WEATHER]\n"
            + retrieved_context
            + "\nUse these verified reference facts where relevant and cite the authority name naturally."
        )
    if conversational_intent:
        base_instruction += (
            f"\n[CONVERSATIONAL INTENT]\n"
            f"Detected intent: {conversational_intent.get('intent')} "
            f"(category: {conversational_intent.get('category')}, "
            f"language: {conversational_intent.get('language')}). "
            "Respond naturally and conversationally in the user's language (if transliterated Bengali "
            "such as bn-latn, reply in natural Bengali)."
        )
    return base_instruction


def _sanitize_history(raw_history):
    """Validate and cap conversation turns to at most MAX_GEMINI_HISTORY_TURNS."""
    if not isinstance(raw_history, list):
        return []
    sanitized = []
    for item in raw_history[-MAX_GEMINI_HISTORY_TURNS:]:
        if not isinstance(item, dict):
            continue
        raw_role = item.get("role")
        if raw_role == "user":
            role = "user"
        elif raw_role in ("model", "bot", "assistant"):
            role = "model"
        else:
            continue

        text = ""
        if isinstance(item.get("text"), str):
            text = item["text"].strip()
        elif isinstance(item.get("parts"), list) and item["parts"]:
            first_part = item["parts"][0]
            if isinstance(first_part, dict) and isinstance(first_part.get("text"), str):
                text = first_part["text"].strip()

        if not text:
            continue
        sanitized.append({
            "role": role,
            "parts": [{"text": text[:MAX_HISTORY_TEXT_LEN]}],
        })
    return sanitized[-MAX_GEMINI_HISTORY_TURNS:]


def _session_enabled():
    return has_request_context() and bool(current_app.secret_key)


def _load_isolated_history(data):
    """
    Load per-user history from Flask's signed cookie session when configured,
    or from sanitized client-supplied history; otherwise return [] (never global).
    """
    if isinstance(data, dict) and data.get("reset_history") is True:
        if _session_enabled():
            try:
                session.pop(SESSION_HISTORY_KEY, None)
            except Exception:
                pass
        return []

    if _session_enabled():
        try:
            session_turns = _sanitize_history(session.get(SESSION_HISTORY_KEY, []))
            if session_turns:
                return session_turns
        except Exception:
            return []
    return _sanitize_history((data or {}).get("history"))


def _save_isolated_history(history, user_message, reply_text):
    """Persist up to MAX_GEMINI_HISTORY_TURNS into the current user's signed session."""
    if not _session_enabled():
        return
    updated = list(history)
    updated.append({"role": "user", "parts": [{"text": user_message[:MAX_HISTORY_TEXT_LEN]}]})
    updated.append({"role": "model", "parts": [{"text": reply_text[:MAX_HISTORY_TEXT_LEN]}]})
    session.permanent = True
    session[SESSION_HISTORY_KEY] = updated[-MAX_GEMINI_HISTORY_TURNS:]


def _safe_retrieve_knowledge(query, top_k=4):
    """Retrieve relevant knowledge-base records without failing if the index is unavailable."""
    try:
        return search_knowledge(query, top_k=top_k)
    except Exception as exc:
        logger.warning("Knowledge-base retrieval unavailable (%s).", type(exc).__name__)
        return []


def _safe_match_conversation(query):
    """Match conversational intent from conversation.jsonl without failing if unavailable."""
    try:
        return match_conversational_intent(query)
    except Exception as exc:
        logger.warning("Conversational dataset unavailable (%s).", type(exc).__name__)
        return None


def generate_gemini_response(
    user_message,
    context_summary="",
    history=None,
    retrieved_context="",
    conversational_intent=None,
):
    """
    Call Google's Gemini REST API with per-user history, ClimateCraft live context,
    retrieved knowledge-base records, and detected conversational intent.
    Returns reply text or None on fallback.
    """
    api_key = _get_gemini_api_key()
    if not api_key:
        return None

    contents = list(_sanitize_history(history or []))
    contents.append({"role": "user", "parts": [{"text": user_message}]})

    payload = {
        "systemInstruction": {
            "parts": [{
                "text": _build_system_instruction(
                    context_summary,
                    retrieved_context,
                    conversational_intent=conversational_intent,
                )
            }]
        },
        "contents": contents,
        "generationConfig": {
            "maxOutputTokens": 800,
        },
    }

    try:
        resp = requests.post(
            GEMINI_API_URL,
            headers={
                "Content-Type": "application/json",
                "x-goog-api-key": api_key,
            },
            json=payload,
            timeout=GEMINI_TIMEOUT_SECONDS,
        )
        if resp.status_code != 200:
            error_message = ""
            try:
                response_body = resp.json()
                error_body = (
                    response_body.get("error", {})
                    if isinstance(response_body, dict)
                    else {}
                )
                if isinstance(error_body, dict):
                    message = error_body.get("message", "")
                    if isinstance(message, str):
                        error_message = message.replace(api_key, "[REDACTED]")[:500]
            except ValueError:
                error_message = "Response body was not valid JSON."
            logger.warning(
                "Gemini API returned HTTP %s: %s; using knowledge-base fallback.",
                resp.status_code,
                error_message or "No error message in response.",
            )
            return None

        data = resp.json()
        candidates = data.get("candidates") or []
        if not candidates:
            logger.warning("Gemini API returned no candidates; using knowledge-base fallback.")
            return None

        parts = (candidates[0].get("content") or {}).get("parts") or []
        reply_text = "".join(part.get("text", "") for part in parts).strip()
        return reply_text or None

    except requests.exceptions.Timeout:
        logger.warning("Gemini API request timed out; using knowledge-base fallback.")
        return None
    except requests.exceptions.RequestException as exc:
        logger.warning("Gemini API connection error (%s); using knowledge-base fallback.", type(exc).__name__)
        return None
    except Exception as exc:
        logger.warning("Unexpected Gemini error (%s); using knowledge-base fallback.", type(exc).__name__)
        return None


def _build_fallback_response(user_message, context_summary, retrieved_records, conv_match=None):
    """
    Construct a concise fallback answer following strict priority:
    1. Matched conversational dataset record
    2. Live ClimateCraft context and/or retrieved disaster knowledge-base records
    3. Safe unknown-query response
    """
    is_bn = _is_bengali(user_message)

    if conv_match:
        conv_reply = (conv_match.get("response") or "").strip()
        if conv_reply:
            return conv_reply

    parts = []

    if context_summary:
        parts.append(f"Live ClimateCraft Analysis — {context_summary}")

    if retrieved_records:
        top = retrieved_records[0]
        source = top.get("source")
        ans = top.get("answer", "").strip()
        if ans:
            parts.append(f"{ans} (Source: {source})" if source else ans)

    if parts:
        return "\n\n".join(parts)

    if is_bn:
        return (
            "দুঃখিত, এই মুহূর্তে AI পরিষেবা উপলব্ধ নয় এবং আপনার প্রশ্নের জন্য জ্ঞানভাণ্ডারে উপযুক্ত তথ্য পাওয়া যায়নি। "
            "অনুগ্রহ করে জলবায়ু, আবহাওয়া বা দুর্যোগ নিরাপত্তা বিষয়ে নির্দিষ্টভাবে জিজ্ঞাসা করুন।"
        )
    return (
        "I couldn't reach the AI service right now, and no matching record was found in the "
        "ClimateCraft knowledge base for that query. Please ask a specific question about "
        "weather, climate hazards, or disaster safety."
    )


def handle_chatbot_request(data):
    data = data or {}
    user_message = str(data.get("message", "")).strip()
    if not user_message:
        return {
            "success": False,
            "message": "Please provide a message."
        }, 400

    context_summary = _build_context_summary(data.get("context"))
    history = _load_isolated_history(data)
    conv_match = _safe_match_conversation(user_message)
    retrieved_records = [] if conv_match else _safe_retrieve_knowledge(user_message, top_k=4)
    retrieved_context = format_retrieved_context(retrieved_records)

    response = generate_gemini_response(
        user_message,
        context_summary=context_summary,
        history=history,
        retrieved_context=retrieved_context,
        conversational_intent=conv_match,
    )

    if response is None:
        response = _build_fallback_response(
            user_message,
            context_summary,
            retrieved_records,
            conv_match=conv_match,
        )

    _save_isolated_history(history, user_message, response)

    return {
        "success": True,
        "response": response
    }, 200


# ==========================================
# API SERVER & CLI
# ==========================================

app = Flask(__name__)
CORS(app)


@app.route("/health", methods=["GET"])
def health_check():
    return jsonify({
        "success": True,
        "bot": BOT_NAME
    })


@app.route("/chatbot", methods=["POST"])
def chatbot_reply():
    data = request.get_json(silent=True) or {}
    payload, status = handle_chatbot_request(data)
    return jsonify(payload), status


def run_api_server(host="127.0.0.1", port=5001):
    debug_mode = os.environ.get("FLASK_DEBUG", "false").lower() == "true"
    app.run(host=host, port=port, debug=debug_mode)


def type_text(text):
    for char in text:
        print(char, end="", flush=True)
        time.sleep(0.015)
    print()


def main():
    print("\n====================================")
    print("        CLIMATECRAFT AI")
    print("====================================")
    print("\nType 'exit' to close chatbot.\n")

    history = []
    while True:
        user_input = input("You : ").strip()
        if user_input.lower() in ("exit", "quit", "bye"):
            print()
            type_text(f"{BOT_NAME} : Goodbye 🌍 Stay safe.")
            break

        payload, _ = handle_chatbot_request({"message": user_input, "history": history})
        reply = payload.get("response", "")
        history.append({"role": "user", "text": user_input})
        history.append({"role": "model", "text": reply})
        history = history[-MAX_GEMINI_HISTORY_TURNS:]

        print()
        type_text(f"{BOT_NAME} : {reply}")
        print()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="ClimateCraft chatbot runner")
    parser.add_argument("--mode", choices=["api", "cli"], default="api", help="Run chatbot as API server or CLI.")
    parser.add_argument("--host", default="127.0.0.1", help="API host (only used in api mode).")
    parser.add_argument("--port", type=int, default=5001, help="API port (only used in api mode).")
    args = parser.parse_args()

    if args.mode == "cli":
        main()
    else:
        run_api_server(args.host, args.port)

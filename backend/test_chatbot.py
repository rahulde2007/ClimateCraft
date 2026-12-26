import logging
from unittest.mock import patch

from ai_chatbot import chatbot


class MockResponse:
    def __init__(self, data, status_code=200):
        self.data = data
        self.status_code = status_code

    def json(self):
        return self.data


def test_gemini_request_uses_supported_model_endpoint_and_payload(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    response_body = {
        "candidates": [{
            "content": {
                "parts": [{"text": "Test answer"}],
            },
        }],
    }

    with patch(
        "ai_chatbot.chatbot.requests.post",
        return_value=MockResponse(response_body),
    ) as mock_post:
        reply = chatbot.generate_gemini_response("Test question")

    assert reply == "Test answer"
    mock_post.assert_called_once()
    request_url = mock_post.call_args.args[0]
    request_kwargs = mock_post.call_args.kwargs
    assert request_url == (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        "gemini-3.5-flash-lite:generateContent"
    )
    assert request_kwargs["headers"]["x-goog-api-key"] == "test-gemini-key"
    assert request_kwargs["json"]["contents"] == [{
        "role": "user",
        "parts": [{"text": "Test question"}],
    }]
    assert request_kwargs["json"]["generationConfig"] == {"maxOutputTokens": 800}


def test_gemini_404_logs_provider_message_and_uses_knowledge_fallback(
    monkeypatch,
    caplog,
):
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    google_error = (
        "models/gemini-3.5-flash-lite was not found or does not support "
        "generateContent for API version v1beta"
    )

    with patch(
        "ai_chatbot.chatbot.requests.post",
        return_value=MockResponse({
            "error": {
                "code": 404,
                "message": google_error,
                "status": "NOT_FOUND",
            },
        }, status_code=404),
    ), patch.object(
        chatbot, "_safe_match_conversation", return_value=None
    ), patch.object(
        chatbot,
        "_safe_retrieve_knowledge",
        return_value=[{
            "source": "Test Guide",
            "answer": "Follow official local weather warnings.",
        }],
    ), patch.object(
        chatbot, "format_retrieved_context", return_value="Test context"
    ), caplog.at_level(logging.WARNING, logger="climatecraft.chatbot"):
        response, status_code = chatbot.handle_chatbot_request({
            "message": "What should I do during a storm?",
        })

    assert status_code == 200
    assert response["success"] is True
    assert "Follow official local weather warnings." in response["response"]
    assert google_error in caplog.text
    assert "test-gemini-key" not in caplog.text

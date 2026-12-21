const CHATBOT_API_URL = (() => {
    if (window.__BACKEND_URL__ && typeof window.__BACKEND_URL__ === 'string' && window.__BACKEND_URL__.trim() !== '') {
        return window.__BACKEND_URL__.replace(/\/+$/, '') + '/chatbot';
    }
    if (
        window.location.protocol === "file:" ||
        ["3000", "5173", "5500", "8080"].includes(window.location.port)
    ) {
        return "http://127.0.0.1:5000/chatbot";
    }
    return window.location.origin + "/chatbot";
})();

let globalChatHistory = [];

function syncEmptyState(container) {
    if (!container) return;
    const hasContent = Boolean(
        container.querySelector('.chatbot-message, .chatbot-typing-indicator')
    );
    const existingEmpty = container.querySelector('.chatbot-empty');
    if (hasContent) {
        if (existingEmpty) existingEmpty.remove();
        return;
    }
    if (!existingEmpty) {
        const emptyEl = document.createElement('div');
        emptyEl.className = 'chatbot-empty';
        emptyEl.textContent = 'Start a conversation.';
        container.appendChild(emptyEl);
    }
}

function appendChatMessage(container, text, role, shouldSave = true) {
    const message = document.createElement('div');
    message.className = `chatbot-message ${role}-message`;
    message.textContent = text;
    message.style.whiteSpace = 'pre-wrap';
    container.appendChild(message);
    syncEmptyState(container);
    container.scrollTop = container.scrollHeight;

    if (shouldSave) {
        globalChatHistory.push({ text, role });
    }
}

const MIN_TYPING_DURATION_MS = 3500;

function removeTypingIndicator(container) {
    if (!container) return;
    container.querySelectorAll('.chatbot-typing-indicator').forEach((el) => el.remove());
    syncEmptyState(container);
}

function showTypingIndicator(container) {
    if (!container) return null;
    removeTypingIndicator(container);

    const indicator = document.createElement('div');
    indicator.className = 'chatbot-message bot-message chatbot-typing-indicator';
    indicator.setAttribute('role', 'status');
    indicator.setAttribute('aria-label', 'ClimateBot is typing');

    for (let i = 0; i < 3; i += 1) {
        const dot = document.createElement('span');
        dot.className = 'chatbot-typing-dot';
        dot.setAttribute('aria-hidden', 'true');
        indicator.appendChild(dot);
    }

    container.appendChild(indicator);
    syncEmptyState(container);
    container.scrollTop = container.scrollHeight;
    return indicator;
}

function waitRemainingTypingTime(startTimeMs, minDurationMs = MIN_TYPING_DURATION_MS) {
    const elapsed = Date.now() - startTimeMs;
    const remaining = minDurationMs - elapsed;
    if (remaining <= 0) {
        return Promise.resolve();
    }
    return new Promise((resolve) => setTimeout(resolve, remaining));
}

function setChatStatus(statusElement, text) {
    if (!statusElement.getAttribute('aria-live')) {
        statusElement.setAttribute('aria-live', 'polite');
        statusElement.setAttribute('role', 'status');
    }

    if (!text) {
        statusElement.textContent = '';
        statusElement.classList.add('hidden');
        return;
    }
    statusElement.textContent = text;
    statusElement.classList.remove('hidden');
}

function getOfflineChatbotReply(message) {
    const lowerMessage = message.toLowerCase();

    if (lowerMessage.includes('flood') || lowerMessage.includes('flooding')) {
        return "🌊 Flood safety: move to higher ground, avoid walking or driving through floodwater, keep emergency supplies ready, and follow local evacuation updates.";
    }

    if (lowerMessage.includes('heatwave') || lowerMessage.includes('heat') || lowerMessage.includes('extreme heat')) {
        return "🔥 Heatwave safety: drink water often, avoid direct afternoon sun, wear light clothing, check on vulnerable people, and seek cooling support if you feel dizzy or weak.";
    }

    if (lowerMessage.includes('cyclone') || lowerMessage.includes('hurricane') || lowerMessage.includes('typhoon')) {
        return "🌀 Cyclone safety: secure loose outdoor items, charge devices, keep documents and medicines ready, stay away from windows, and follow official shelter guidance.";
    }

    if (lowerMessage.includes('wildfire') || lowerMessage.includes('fire')) {
        return "🌲 Wildfire safety: monitor evacuation alerts, reduce smoke exposure, keep masks and medicines ready, close windows, and leave early if officials warn your area.";
    }

    if (lowerMessage.includes('drought') || lowerMessage.includes('dry')) {
        return "☀️ Drought safety: conserve water, fix leaks promptly, avoid non-essential outdoor watering, and follow local water conservation advisories.";
    }

    if (lowerMessage.includes('climate change') || lowerMessage.includes('climate')) {
        return "🌎 Climate change can intensify heavy rainfall, heatwaves, drought, and storms. Preparedness, early warnings, and resilient local planning reduce risk.";
    }

    return "💡 I can help with flood safety, heatwaves, cyclones, wildfire preparedness, drought, and climate risk basics. Try asking for safety tips for one hazard.";
}

document.addEventListener('DOMContentLoaded', () => {
    const panel = document.getElementById('chatbot-panel');
    const toggleButton = document.getElementById('chatbot-toggle');
    const closeButton = document.getElementById('chatbot-close');
    const form = document.getElementById('chatbot-form');
    const input = document.getElementById('chatbot-input');
    const sendButton = document.getElementById('chatbot-send-btn');
    const messages = document.getElementById('chatbot-messages');
    const status = document.getElementById('chatbot-status');

    if (!panel || !toggleButton || !closeButton || !form || !input || !messages || !status) {
        return;
    }

    const syncSendState = () => {
        if (sendButton) {
            sendButton.disabled = !input.value.trim();
        }
    };

    syncSendState();
    input.addEventListener('input', syncSendState);
    input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            if (input.value.trim()) {
                form.dispatchEvent(new Event('submit', { cancelable: true }));
            }
        }
    });

    messages.setAttribute('aria-live', 'polite');
    messages.setAttribute('aria-relevant', 'additions');

    globalChatHistory = [];
    messages.innerHTML = '';
    removeTypingIndicator(messages);
    syncEmptyState(messages);
    setChatStatus(status, '');
    try {
        localStorage.removeItem('climate_chatbot_history');
    } catch (error) {
        console.error("Failed to clear saved chat history:", error);
    }

    const openPanel = () => {
        panel.classList.remove('hidden');
        toggleButton.setAttribute('aria-expanded', 'true');
        input.focus();
    };

    const closePanel = () => {
        panel.classList.add('hidden');
        toggleButton.setAttribute('aria-expanded', 'false');
    };

    window.openClimateBot = openPanel;

    toggleButton.addEventListener('click', () => {
        if (panel.classList.contains('hidden')) {
            openPanel();
            return;
        }
        closePanel();
    });

    closeButton.addEventListener('click', closePanel);

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !panel.classList.contains('hidden')) {
            closePanel();
        }
    });

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const message = input.value.trim();

        const lastMsg = messages.lastChild;
        if (!message && lastMsg && lastMsg.textContent === "⚠️ Please enter a message.") {
            return;
        }

        if (!message) {
            appendChatMessage(messages, "⚠️ Please enter a message.", "bot", true);
            return;
        }

        const recentHistory = globalChatHistory
            .filter(item => item && item.text && !item.text.startsWith('⚠️'))
            .slice(-10)
            .map(item => ({
                role: item.role === 'user' ? 'user' : 'model',
                text: item.text
            }));

        appendChatMessage(messages, message, 'user', true);
        input.value = '';
        syncSendState();

        const requestStartTime = Date.now();
        showTypingIndicator(messages);
        setChatStatus(status, 'ClimateBot is analyzing...');

        const lowerMsg = message.toLowerCase();
        const activeReport = window.activeClimateReport;

        if (activeReport && (
            lowerMsg.includes("here") ||
            lowerMsg.includes("current") ||
            lowerMsg.includes("this") ||
            lowerMsg.includes("summary") ||
            lowerMsg.includes(activeReport.location.city.toLowerCase())
        )) {
            await waitRemainingTypingTime(requestStartTime);
            let responseText = `Here is the current weather & risk summary for ${activeReport.location.city}:\n\n`;
            responseText += `🌡️ Temp: ${activeReport.weather.temperature} °C | 💧 Humid: ${activeReport.weather.humidity}%\n`;
            responseText += `🌧️ Rain: ${activeReport.weather.rainfall} mm | 🌪️ Wind: ${activeReport.weather.wind_speed} km/h\n\n`;
            responseText += `⚠️ Hazard Risk Ratings (Scale 0-1.0):\n`;
            responseText += `- Flood Risk: ${activeReport.risks.flood_risk} (Threshold: 0.65)\n`;
            responseText += `- Heat Risk: ${activeReport.risks.heat_risk} (Threshold: 0.75)\n`;
            responseText += `- Wildfire Risk: ${activeReport.risks.wildfire_risk} (Threshold: 0.65)\n`;
            responseText += `- Cyclone Risk: ${activeReport.risks.cyclone_risk} (Threshold: 0.60)\n`;
            responseText += `- Drought Risk: ${activeReport.risks.drought_risk} (Threshold: 0.70)\n\n`;
            responseText += `📢 Current Advisory Alert:\n`;
            responseText += activeReport.alerts.join('\n');

            removeTypingIndicator(messages);
            appendChatMessage(messages, responseText, 'bot', true);
            setChatStatus(status, '');
            return;
        }

        try {
            const response = await fetch(CHATBOT_API_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    message,
                    context: window.lastAnalysisContext || null,
                    history: recentHistory,
                    reset_history: recentHistory.length === 0,
                })
            });

            const data = await response.json();
            await waitRemainingTypingTime(requestStartTime);
            removeTypingIndicator(messages);

            if (!response.ok || !data.success) {
                appendChatMessage(
                    messages,
                    data.message || 'Unable to get a chatbot response right now.',
                    'bot',
                    true
                );
                setChatStatus(status, '');
                return;
            }

            appendChatMessage(messages, data.response, 'bot', true);
            setChatStatus(status, '');

        } catch (error) {
            console.error(error);
            await waitRemainingTypingTime(requestStartTime);
            removeTypingIndicator(messages);
            appendChatMessage(
                messages,
                getOfflineChatbotReply(message),
                'bot',
                true
            );
            setChatStatus(status, '');
        }
    });
});

// ==========================================================================
// ClimateCraft — Landing Page Script
// Preserves backend /weather integration, adds mobile menu & error states
// ==========================================================================

function resolveApiUrl() {
  if (
    window.__BACKEND_URL__ &&
    typeof window.__BACKEND_URL__ === "string" &&
    window.__BACKEND_URL__.trim() !== ""
  ) {
    return window.__BACKEND_URL__.replace(/\/+$/, "") + "/weather";
  }

  if (
    window.location.protocol === "file:" ||
    ["3000", "5173", "5500", "8080"].includes(window.location.port)
  ) {
    return "http://127.0.0.1:5000/weather";
  }

  return window.location.origin + "/weather";
}

const API_URL = resolveApiUrl();

async function getWeatherData() {
  const city = document.getElementById("city").value.trim();
  const state = document.getElementById("state").value.trim();
  const country = document.getElementById("country").value.trim();

  const loading = document.getElementById("loading");
  const weatherCard = document.getElementById("weather-card");
  const weatherEmpty = document.getElementById("weather-empty");
  const weatherError = document.getElementById("weather-error");
  const alertBox = document.getElementById("alert-box");

  const showError = (msg) => {
    if (weatherError) {
      weatherError.textContent = msg;
      weatherError.classList.remove("hidden");
    } else {
      alert(msg);
    }
  };

  if (!city || !state || !country) {
    showError("Please enter city, state, and country.");
    return;
  }

  if (weatherError) weatherError.classList.add("hidden");
  if (weatherEmpty) weatherEmpty.classList.add("hidden");
  loading.classList.remove("hidden");
  weatherCard.classList.add("hidden");

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ city, state, country }),
    });

    const data = await response.json();
    loading.classList.add("hidden");

    if (!response.ok || !data.success) {
      showError(data.message || `Server error (${response.status})`);
      return;
    }

    window.activeClimateReport = data;
    window.lastAnalysisContext = {
      location: data.location,
      weather: data.weather,
      risks: data.risks,
    };

    document.getElementById("location").innerText =
      `${data.location.city}, ${data.location.state}, ${data.location.country}`;
    document.getElementById("temperature").innerText =
      `${data.weather.temperature} °C`;
    document.getElementById("humidity").innerText =
      `${data.weather.humidity} %`;
    document.getElementById("rainfall").innerText =
      `${data.weather.rainfall} mm`;
    document.getElementById("wind").innerText =
      `${data.weather.wind_speed} km/h`;

    const dialValEl = document.getElementById("weather-dial-value");
    const dialArcEl = document.getElementById("weather-dial-arc");
    const dialThumbEl = document.getElementById("weather-dial-thumb");
    const dialCardEl = document.querySelector(".weather-dial-card");
    const tempNum = Number(data.weather.temperature);
    if (Number.isFinite(tempNum) && dialValEl && dialArcEl && dialThumbEl && dialCardEl) {
      const roundedTemp = Math.round(tempNum);
      dialValEl.textContent = `${roundedTemp < 10 && roundedTemp >= 0 ? `0${roundedTemp}` : roundedTemp}°`;
      const pct = Math.max(0.06, Math.min(1, tempNum / 45));
      const arcLength = 339.29;
      dialArcEl.style.strokeDashoffset = String(arcLength * (1 - pct));

      const angleRad = ((135 + pct * 270) * Math.PI) / 180;
      dialThumbEl.setAttribute("cx", (100 + 72 * Math.cos(angleRad)).toFixed(2));
      dialThumbEl.setAttribute("cy", (100 + 72 * Math.sin(angleRad)).toFixed(2));

      const mode = tempNum < 15 ? "cool" : tempNum <= 26 ? "eco" : "heat";
      dialCardEl.setAttribute("data-thermal-mode", mode);
    }

    document.getElementById("flood-risk").innerText = data.risks.flood_risk;
    document.getElementById("heat-risk").innerText = data.risks.heat_risk;
    const wildfireEl = document.getElementById("wildfire-risk");
    const cycloneEl = document.getElementById("cyclone-risk");
    const droughtEl = document.getElementById("drought-risk");
    if (wildfireEl) wildfireEl.innerText = data.risks.wildfire_risk;
    if (cycloneEl) cycloneEl.innerText = data.risks.cyclone_risk;
    if (droughtEl) droughtEl.innerText = data.risks.drought_risk;

    const fullReportLink = document.getElementById("open-full-analysis-link");
    if (fullReportLink) {
      const params = new URLSearchParams({
        city: data.location.city || city,
        state: data.location.state || state,
        country: data.location.country || country,
      });
      fullReportLink.href = `analysis.html?${params.toString()}`;
    }

    let alertsHTML = "";
    data.alerts.forEach((alertMessage) => {
      alertsHTML += `<div class="notification">${alertMessage}</div>`;
    });

    alertBox.innerHTML = alertsHTML;
    alertBox.classList.remove("hidden");
    weatherCard.classList.remove("hidden");
  } catch (error) {
    console.error(error);
    loading.classList.add("hidden");
    showError("Unable to reach the ClimateCraft backend server.");
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const weatherForm = document.getElementById("home-weather-form");
  if (weatherForm) {
    weatherForm.addEventListener("submit", (e) => {
      e.preventDefault();
      getWeatherData();
    });
  }

  const footerSubscribeForm = document.getElementById("footer-subscribe-form");
  const footerSubscribeInput = document.getElementById("footer-subscribe-input");
  const footerSubscribeBtn = document.getElementById("footer-subscribe-btn");
  if (footerSubscribeForm && footerSubscribeInput && footerSubscribeBtn) {
    footerSubscribeForm.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!footerSubscribeInput.value.trim()) return;
      footerSubscribeBtn.textContent = "Subscribed!";
      footerSubscribeInput.value = "";
      window.setTimeout(() => {
        footerSubscribeBtn.textContent = "Subscribe";
      }, 4000);
    });
  }

  // Rotating hero word animation (Butterfly-main timing: 1800ms)
  const typedWordEl = document.getElementById("hero-typed-word");
  if (typedWordEl && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const words = ["Cities", "Regions", "Teams"];
    let wordIndex = 0;
    window.setInterval(() => {
      wordIndex = (wordIndex + 1) % words.length;
      typedWordEl.textContent = words[wordIndex];
      typedWordEl.style.animation = "none";
      void typedWordEl.offsetWidth;
      typedWordEl.style.animation = "";
    }, 1800);
  }

  // ENGINE ClimateCraft Intelligence — Interactive Orbital Hazard Core
  const engineShell = document.getElementById("engine-intelligence");
  const hazardTabs = document.querySelectorAll(".engine-hazard-tab");
  const gaugeArc = document.getElementById("engine-gauge-arc");
  const thresholdValEl = document.getElementById("engine-threshold-value");
  const thresholdLabelEl = document.getElementById("engine-threshold-label");
  const hazardDescEl = document.getElementById("engine-hazard-desc");
  const sysReadoutEl = document.getElementById("engine-sys-readout");

  if (engineShell && hazardTabs.length && gaugeArc && thresholdValEl && thresholdLabelEl && hazardDescEl) {
    const circumference = 2 * Math.PI * 68; // r=68 -> 427.26
    const setThreshold = (tab) => {
      const val = parseFloat(tab.dataset.threshold || "0.65");
      const color = tab.dataset.color || "#28d160";
      const code = tab.dataset.code || "FLOOD";

      engineShell.style.setProperty("--engine-accent", color);
      gaugeArc.style.strokeDashoffset = String(circumference * (1 - val));
      thresholdValEl.textContent = val.toFixed(2);
      thresholdLabelEl.textContent = tab.dataset.label || "";
      hazardDescEl.textContent = tab.dataset.desc || "";
      if (sysReadoutEl) {
        sysReadoutEl.textContent = `${code} · TRIGGER ≥ ${val.toFixed(2)}`;
      }
      hazardTabs.forEach((btn) => {
        const isActive = btn === tab;
        btn.classList.toggle("active", isActive);
        btn.setAttribute("aria-selected", String(isActive));
      });
    };

    hazardTabs.forEach((tab) => {
      tab.addEventListener("click", () => setThreshold(tab));
    });
  }

  // FAQ Accordion (single-open collapsible, matching Butterfly-main)
  const faqTriggers = document.querySelectorAll(".faq-trigger-btn");
  if (faqTriggers.length) {
    const closeFaq = (btn) => {
      const targetId = btn.getAttribute("aria-controls");
      const panel = targetId ? document.getElementById(targetId) : null;
      btn.setAttribute("aria-expanded", "false");
      if (panel) {
        panel.classList.remove("is-open");
        panel.hidden = true;
      }
    };

    const openFaq = (btn) => {
      const targetId = btn.getAttribute("aria-controls");
      const panel = targetId ? document.getElementById(targetId) : null;
      btn.setAttribute("aria-expanded", "true");
      if (panel) {
        panel.hidden = false;
        void panel.offsetHeight;
        panel.classList.add("is-open");
      }
    };

    faqTriggers.forEach((btn) => {
      btn.addEventListener("click", () => {
        const isExpanded = btn.getAttribute("aria-expanded") === "true";
        faqTriggers.forEach((other) => {
          if (other !== btn) closeFaq(other);
        });
        if (isExpanded) {
          closeFaq(btn);
        } else {
          openFaq(btn);
        }
      });
    });
  }
});

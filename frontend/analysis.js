// ==========================================================================
// ClimateCraft — Analysis Dashboard Script
// Preserves all backend integrations, GIS map, charts, and recent searches
// ==========================================================================

function resolveBackendEndpoint(path) {
  if (
    window.__BACKEND_URL__ &&
    typeof window.__BACKEND_URL__ === "string" &&
    window.__BACKEND_URL__.trim() !== ""
  ) {
    return window.__BACKEND_URL__.replace(/\/+$/, "") + path;
  }
  if (
    window.location.protocol === "file:" ||
    (["localhost", "127.0.0.1"].includes(window.location.hostname) &&
      window.location.port !== "5000")
  ) {
    return "http://127.0.0.1:5000" + path;
  }
  return window.location.origin + path;
}

const API_URL = resolveBackendEndpoint("/weather");

let mapInstance = null;
let activeMapMarker = null;
let lastMapCoords = null;
let weatherChartInstance = null;
let riskChartInstance = null;
let temperatureChartInstance = null;

function renderMapUnavailable(mapEl, reason) {
  if (!mapEl) return;
  if (mapInstance) {
    mapInstance.remove();
    mapInstance = null;
  }
  activeMapMarker = null;
  lastMapCoords = null;
  mapEl.innerHTML = `
    <div class="map-unavailable-state" role="status">
      <div class="map-unavailable-icon" aria-hidden="true">🗺️</div>
      <div class="map-unavailable-title">Location Coordinates Unavailable</div>
      <p class="map-unavailable-text">${reason}</p>
    </div>
  `;
}

function renderLeafletMap(data) {
  const mapEl = document.getElementById("map");
  if (!mapEl) return;

  const rawLat = data?.location?.latitude;
  const rawLon = data?.location?.longitude;
  const lat = rawLat === null || rawLat === undefined || rawLat === "" ? NaN : Number(rawLat);
  const lon = rawLon === null || rawLon === undefined || rawLon === "" ? NaN : Number(rawLon);

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    renderMapUnavailable(
      mapEl,
      "Valid latitude and longitude coordinates were not returned for this location."
    );
    return;
  }

  if (typeof window.L === "undefined") {
    renderMapUnavailable(
      mapEl,
      "Leaflet map library could not be loaded. Please check your internet connection."
    );
    return;
  }

  lastMapCoords = [lat, lon];

  const locationParts = [
    data.location.city,
    data.location.state,
    data.location.country,
  ].filter(Boolean);
  const locationLabel = locationParts.join(", ");

  if (!mapInstance) {
    mapEl.innerHTML = "";
    mapInstance = L.map("map", {
      zoomControl: true,
      dragging: true,
      scrollWheelZoom: true,
    }).setView([lat, lon], 11);

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(mapInstance);
  } else {
    mapInstance.setView([lat, lon], 11);
    mapInstance.eachLayer((layer) => {
      if (layer instanceof L.Marker || layer instanceof L.Circle) {
        mapInstance.removeLayer(layer);
      }
    });
  }

  const maxRisk = Math.max(
    data.risks.flood_risk,
    data.risks.heat_risk,
    data.risks.wildfire_risk,
    data.risks.cyclone_risk,
    data.risks.drought_risk
  );
  let circleColor = "#10b981";
  if (maxRisk >= 0.7) circleColor = "#ef4444";
  else if (maxRisk >= 0.5) circleColor = "#f59e0b";

  L.circle([lat, lon], {
    color: circleColor,
    fillColor: circleColor,
    fillOpacity: 0.16,
    radius: 10000,
    interactive: false,
  }).addTo(mapInstance);

  const mapMarker = L.marker([lat, lon], { title: locationLabel }).addTo(mapInstance);
  activeMapMarker = mapMarker;
  const popupEl = document.createElement("div");
  popupEl.className = "leaflet-climate-popup";
  const popupTitle = document.createElement("h4");
  popupTitle.textContent = locationLabel;
  popupEl.appendChild(popupTitle);
  mapMarker.bindPopup(popupEl, {
    className: "cc-location-popup",
    maxWidth: 600,
    minWidth: 0,
    closeButton: false,
    offset: [0, -6],
  });
  mapMarker.openPopup();
  requestAnimationFrame(() => {
    if (mapInstance) {
      mapInstance.invalidateSize();
      mapMarker.getPopup()?.update();
    }
  });
}

window.addEventListener("resize", () => {
  if (mapInstance) {
    mapInstance.invalidateSize();
    if (lastMapCoords) {
      mapInstance.setView(lastMapCoords, mapInstance.getZoom());
    }
    if (activeMapMarker && activeMapMarker.isPopupOpen()) {
      activeMapMarker.getPopup()?.update();
    }
  }
});

window.activeClimateReport = null;

const descriptions = {
  flood: {
    low: "No significant flood risk. Normal conditions.",
    moderate: "Some flood potential. Avoid low-lying areas.",
    high: "Elevated flood risk. Stay away from rivers.",
    critical: "Dangerous floods. Move to higher ground immediately.",
  },
  heat: {
    low: "Comfortable temperatures. No precautions needed.",
    moderate: "Mild heat stress. Stay hydrated.",
    high: "High heat risk. Avoid outdoor exertion.",
    critical: "Extreme heat emergency. Stay indoors.",
  },
  wildfire: {
    low: "Calm conditions. No immediate fire risk.",
    moderate: "Dry conditions. Avoid open burning.",
    high: "Elevated fire risk. Be ready to evacuate.",
    critical: "Critical fire danger. Follow evacuation orders.",
  },
  cyclone: {
    low: "Stable weather. No cyclone activity.",
    moderate: "Low-level indicators. Monitor weather bulletins.",
    high: "Significant cyclone risk. Secure loose objects.",
    critical: "Severe cyclone warning. Seek sturdy shelter.",
  },
  drought: {
    low: "Normal water supply. No drought stress.",
    moderate: "Possible drought stress. Conserve water.",
    high: "Significant drought. Restrict water use.",
    critical: "Severe drought. Comply with rationing measures.",
  },
};

function getChartPalette() {
  return {
    tickColor: "#94a3b8",
    gridColor: "rgba(255, 255, 255, 0.06)",
    legendColor: "#cbd5e1",
  };
}

/**
 * Shared Chart.js legend and tooltip configuration using circular markers.
 */
function getChartPlugins(palette) {
  return {
    legend: {
      labels: {
        color: palette.legendColor,
        usePointStyle: true,
        pointStyle: "circle",
        boxWidth: 8,
        boxHeight: 8,
        padding: 14,
      },
    },
    tooltip: {
      usePointStyle: true,
      boxWidth: 8,
      boxHeight: 8,
      boxPadding: 6,
    },
  };
}

// City Autocomplete
const cityInput = document.getElementById("city");
const suggestionsBox = document.getElementById("city-suggestions");

if (cityInput && suggestionsBox) {
  cityInput.addEventListener("input", async () => {
    const query = cityInput.value.trim();
    const currentQuery = query;

    if (query.length < 2) {
      suggestionsBox.innerHTML = "";
      suggestionsBox.classList.add("hidden");
      return;
    }

    try {
      const CITY_API_URL = resolveBackendEndpoint("/city-suggestions");
      const response = await fetch(
        `${CITY_API_URL}?q=${encodeURIComponent(query)}`
      );
      const cities = await response.json();

      if (cityInput.value.trim() !== currentQuery) return;

      suggestionsBox.innerHTML = "";
      if (!Array.isArray(cities) || cities.length === 0) {
        suggestionsBox.classList.add("hidden");
        return;
      }

      suggestionsBox.classList.remove("hidden");
      cities.forEach((city) => {
        const item = document.createElement("div");
        item.className = "city-suggestion-item";
        item.setAttribute("role", "option");
        item.textContent = [city.city, city.state, city.country]
          .filter(Boolean)
          .join(", ");

        item.addEventListener("click", () => {
          cityInput.value = city.city || "";
          document.getElementById("state").value = city.state || "";
          document.getElementById("country").value = city.country || "";
          suggestionsBox.innerHTML = "";
          suggestionsBox.classList.add("hidden");
        });

        suggestionsBox.appendChild(item);
      });
    } catch (err) {
      console.error("Autocomplete Error:", err);
    }
  });

  document.addEventListener("click", (e) => {
    if (!cityInput.contains(e.target) && !suggestionsBox.contains(e.target)) {
      suggestionsBox.classList.add("hidden");
    }
  });
}

function getRiskLevel(score, riskType) {
  const type = riskType.toLowerCase();
  const d = descriptions[type] || descriptions.flood;

  if (score <= 0.29) return { label: "Low", cssClass: "low", desc: d.low };
  if (score <= 0.49)
    return { label: "Moderate", cssClass: "moderate", desc: d.moderate };
  if (score <= 0.69) return { label: "High", cssClass: "high", desc: d.high };
  return { label: "Critical", cssClass: "critical", desc: d.critical };
}

function generateRecommendations(risks) {
  const recommendations = [];

  if (risks.flood >= 0.7) {
    recommendations.push(
      "Avoid low-lying and flood-prone areas.",
      "Keep emergency supplies and important documents ready."
    );
  }
  if (risks.heat >= 0.7) {
    recommendations.push(
      "Stay hydrated throughout the day.",
      "Avoid outdoor activities during peak heat hours."
    );
  }
  if (risks.wildfire >= 0.7) {
    recommendations.push(
      "Avoid forested areas and open flames.",
      "Prepare for possible evacuation notices."
    );
  }
  if (risks.cyclone >= 0.7) {
    recommendations.push(
      "Secure loose outdoor objects.",
      "Keep emergency kits and communication devices ready."
    );
  }
  if (risks.drought >= 0.7) {
    recommendations.push(
      "Conserve water whenever possible.",
      "Follow local water restriction guidelines."
    );
  }

  if (recommendations.length === 0) {
    recommendations.push(
      "Current climate risks are low. Continue monitoring weather conditions."
    );
  }

  return recommendations;
}

async function getWeatherData() {
  const city = document.getElementById("city").value.trim();
  const state = document.getElementById("state").value.trim();
  const country = document.getElementById("country").value.trim();
  const loading = document.getElementById("loading");
  const messageBox = document.getElementById("message-box");
  const results = document.getElementById("results");
  const emptyState = document.getElementById("analysis-empty-state");
  const alertBox = document.getElementById("alert-box");
  const resultStatus = document.getElementById("result-status");
  const resultSummary = document.getElementById("result-summary");
  const statusPill = document.getElementById("status-pill");
  const analyzeBtn = document.getElementById("analyze-btn");
  const demoIndicator = document.getElementById("demo-mode-indicator");
  const dispatchLogsBox = document.getElementById("dispatch-logs-box");

  const showMessage = (message, tone) => {
    messageBox.textContent = message;
    messageBox.classList.remove("hidden", "is-error", "is-success");
    if (tone) messageBox.classList.add(tone);
  };

  const hideMessage = () => {
    messageBox.textContent = "";
    messageBox.classList.add("hidden");
    messageBox.classList.remove("is-error", "is-success");
  };

  if (!city || !state || !country) {
    showMessage("Please fill all fields (City, State, Country).", "is-error");
    return;
  }

  loading.classList.remove("hidden");
  analyzeBtn.disabled = true;
  analyzeBtn.textContent = "Analyzing...";

  hideMessage();
  results.classList.add("hidden");
  alertBox.classList.add("hidden");
  alertBox.innerHTML = "";

  let data;
  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ city, state, country }),
    });

    data = await response.json();
    loading.classList.add("hidden");
    analyzeBtn.disabled = false;
    analyzeBtn.innerText = "Analyze Climate Risk";

    if (!response.ok || !data.success) {
      showMessage(data.message || "Location not found.", "is-error");
      return;
    }
  } catch (networkError) {
    console.error("Backend request failed:", networkError);
    loading.classList.add("hidden");
    analyzeBtn.disabled = false;
    analyzeBtn.textContent = "Analyze Climate Risk";
    showMessage("Unable to reach the ClimateCraft backend server.", "is-error");
    return;
  }

  try {
    hideMessage();
    if (emptyState) emptyState.classList.add("hidden");

    saveRecentSearch(city, state, country);
    window.activeClimateReport = data;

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

    const riskEntries = [
      { key: "flood", id: "flood-risk", score: data.risks.flood_risk },
      { key: "heat", id: "heat-risk", score: data.risks.heat_risk },
      { key: "wildfire", id: "wildfire-risk", score: data.risks.wildfire_risk },
      { key: "cyclone", id: "cyclone-risk", score: data.risks.cyclone_risk },
      { key: "drought", id: "drought-risk", score: data.risks.drought_risk },
    ];

    riskEntries.forEach(({ key, id, score }) => {
      const card = document.querySelector(`.risk-card.${key}`);
      const scoreEl = document.getElementById(id);
      if (scoreEl) scoreEl.innerText = score;
      if (!card) return;
      const level = getRiskLevel(score, key);
      const labelEl = card.querySelector(".risk-label");
      labelEl.textContent = level.label;
      labelEl.className = "risk-label " + level.cssClass;
      card.querySelector(".risk-description").textContent = level.desc;
    });

    const recommendationsPanel = document.getElementById("recommendations-panel");
    const recommendationsList = document.getElementById("recommendations-list");
    const recommendations = generateRecommendations({
      flood: data.risks.flood_risk,
      heat: data.risks.heat_risk,
      wildfire: data.risks.wildfire_risk,
      cyclone: data.risks.cyclone_risk,
      drought: data.risks.drought_risk,
    });
    recommendationsList.innerHTML = recommendations
      .map((item) => `<li>✅ ${item}</li>`)
      .join("");
    recommendationsPanel.classList.remove("hidden");

    window.lastAnalysisContext = {
      location: { city, state, country },
      weather: data.weather,
      risks: {
        flood_risk: data.risks.flood_risk,
        heat_risk: data.risks.heat_risk,
        wildfire_risk: data.risks.wildfire_risk,
        cyclone_risk: data.risks.cyclone_risk,
        drought_risk: data.risks.drought_risk,
      },
    };

    const badge = document.getElementById("chatbot-context-badge");
    if (badge) {
      badge.textContent = `📍 Context: ${city}, ${state}`;
      badge.style.display = "inline-block";
    }

    if (data.demo_mode) {
      demoIndicator.classList.remove("hidden");
    } else {
      demoIndicator.classList.add("hidden");
    }

    let alertsHTML = "";
    data.alerts.forEach((alertMessage) => {
      const badgeClass = alertMessage.includes("✅")
        ? "alert-warning"
        : "alert-danger";
      alertsHTML += `<div class="alert-box ${badgeClass}">${alertMessage}</div>`;
    });
    alertBox.innerHTML = alertsHTML;
    alertBox.classList.remove("hidden");

    // Leaflet + OpenStreetMap GIS Map
    const lat = Number(data?.location?.latitude);
    const lon = Number(data?.location?.longitude);
    renderLeafletMap(data);

    // 5-Day Forecast Cards
    const forecastContainer = document.getElementById("forecast-cards-container");
    forecastContainer.innerHTML = "";

    data.forecast.forEach((day) => {
      const dateObj = new Date(day.date);
      const formattedDate = dateObj.toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
      });

      const maxDayRisk = Math.max(
        day.risks.flood_risk,
        day.risks.heat_risk,
        day.risks.wildfire_risk,
        day.risks.cyclone_risk,
        day.risks.drought_risk
      );
      const isDanger = maxDayRisk >= 0.65;
      const alertTag = isDanger ? "⚠️ High Hazard" : "✅ Normal";

      const riskMap = {
        Flood: day.risks.flood_risk,
        Heat: day.risks.heat_risk,
        Wildfire: day.risks.wildfire_risk,
        Cyclone: day.risks.cyclone_risk,
        Drought: day.risks.drought_risk,
      };
      const sortedRisks = Object.entries(riskMap).sort((a, b) => b[1] - a[1]);

      const card = document.createElement("div");
      card.className = "forecast-card";
      card.innerHTML = `
        <div class="forecast-date">${formattedDate}</div>
        <div class="forecast-temp">${day.temperature} °C</div>
        <div class="forecast-details">
          <span>💧 Humid: ${day.humidity}%</span>
          <span>🌧 Rain: ${day.rainfall} mm</span>
          <span>🌪 Wind: ${day.wind_speed} km/h</span>
        </div>
        <div class="forecast-risk-indicator ${isDanger ? "has-danger" : ""}">
          ${alertTag}
        </div>
        <div class="forecast-primary-cause">
          Primary: ${sortedRisks[0][0]} (${sortedRisks[0][1].toFixed(2)})
        </div>
        <div class="forecast-secondary-cause">
          Secondary: ${sortedRisks[1][0]} (${sortedRisks[1][1].toFixed(2)})
        </div>
      `;
      forecastContainer.appendChild(card);
    });

    // Forecast Charts
    const palette = getChartPalette();
    const forecastLabels = data.forecast.map((day) => {
      const dateObj = new Date(day.date);
      return dateObj.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      });
    });

    if (weatherChartInstance) weatherChartInstance.destroy();
    const ctx1 = document.getElementById("weatherChart").getContext("2d");
    weatherChartInstance = new Chart(ctx1, {
      type: "bar",
      data: {
        labels: forecastLabels,
        datasets: [
          {
            label: "Rainfall (mm)",
            data: data.forecast.map((day) => day.rainfall),
            backgroundColor: "rgba(6, 182, 212, 0.35)",
            borderColor: "#06b6d4",
            borderWidth: 1,
            yAxisID: "yRain",
          },
          {
            label: "Temperature (°C)",
            data: data.forecast.map((day) => day.temperature),
            type: "line",
            borderColor: "#10b981",
            backgroundColor: "rgba(16, 185, 129, 0.12)",
            tension: 0.35,
            fill: true,
            yAxisID: "yTemp",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: getChartPlugins(palette),
        scales: {
          x: {
            grid: { color: palette.gridColor },
            ticks: { color: palette.tickColor },
          },
          yTemp: {
            type: "linear",
            position: "left",
            ticks: { color: "#10b981" },
            grid: { color: palette.gridColor },
          },
          yRain: {
            type: "linear",
            position: "right",
            ticks: { color: "#06b6d4" },
            grid: { drawOnChartArea: false },
          },
        },
      },
    });

    if (riskChartInstance) riskChartInstance.destroy();
    const ctx2 = document.getElementById("riskChart").getContext("2d");
    riskChartInstance = new Chart(ctx2, {
      type: "line",
      data: {
        labels: forecastLabels,
        datasets: [
          {
            label: "Flood",
            data: data.forecast.map((day) => day.risks.flood_risk),
            borderColor: "#38bdf8",
            backgroundColor: "#38bdf8",
            tension: 0.3,
            fill: false,
          },
          {
            label: "Heat",
            data: data.forecast.map((day) => day.risks.heat_risk),
            borderColor: "#f59e0b",
            backgroundColor: "#f59e0b",
            tension: 0.3,
            fill: false,
          },
          {
            label: "Wildfire",
            data: data.forecast.map((day) => day.risks.wildfire_risk),
            borderColor: "#f97316",
            backgroundColor: "#f97316",
            tension: 0.3,
            fill: false,
          },
          {
            label: "Cyclone",
            data: data.forecast.map((day) => day.risks.cyclone_risk),
            borderColor: "#a855f7",
            backgroundColor: "#a855f7",
            tension: 0.3,
            fill: false,
          },
          {
            label: "Drought",
            data: data.forecast.map((day) => day.risks.drought_risk),
            borderColor: "#10b981",
            backgroundColor: "#10b981",
            tension: 0.3,
            fill: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: getChartPlugins(palette),
        scales: {
          x: {
            grid: { color: palette.gridColor },
            ticks: { color: palette.tickColor },
          },
          y: {
            min: 0,
            max: 1.0,
            ticks: { color: palette.tickColor },
            grid: { color: palette.gridColor },
          },
        },
      },
    });

    // Update 7-day regional temperature chart for analyzed coordinates
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      fetchAndRenderChart(lat, lon);
    }

    // Dispatch Logs
    dispatchLogsBox.innerHTML = "";
    const addLog = (msg, tone) => {
      const timeStr = new Date().toLocaleTimeString();
      const badgeMap = {
        success: { label: "INFO", icon: "🛡️" },
        warning: { label: "WARNING", icon: "⚠️" },
        critical: { label: "CRITICAL", icon: "🚨" },
      };
      const config = badgeMap[tone] || badgeMap.success;
      const entry = document.createElement("div");
      entry.className = `log-entry ${tone}`;
      entry.innerHTML = `
        <div class="log-header">
          <span class="log-badge">${config.icon} ${config.label}</span>
          <span class="log-time">${timeStr}</span>
        </div>
        <div class="log-message">${msg}</div>
      `;
      dispatchLogsBox.appendChild(entry);
    };

    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      addLog(
        `Monitoring node activated at Lat ${lat.toFixed(4)}, Lon ${lon.toFixed(4)}`,
        "success"
      );
    } else {
      addLog("Monitoring node activated without valid coordinates.", "warning");
    }

    data.alerts.forEach((alert) => {
      if (alert.includes("✅")) {
        addLog("Parameters sit within standard safety thresholds.", "success");
      } else {
        addLog(`ACTIVE ADVISORY: ${alert}`, "critical");
      }
    });

    if (data.risks.wildfire_risk >= 0.5) {
      addLog("Elevated dryness index detected. Fire watch advised.", "warning");
    }
    if (data.risks.drought_risk >= 0.5) {
      addLog("Moisture deficit index elevated.", "warning");
    }

    dispatchLogsBox.scrollTop = dispatchLogsBox.scrollHeight;

    results.classList.remove("hidden");
    requestAnimationFrame(() => {
      setTimeout(() => {
        if (mapInstance) {
          mapInstance.invalidateSize();
          if (lastMapCoords) {
            mapInstance.setView(lastMapCoords, mapInstance.getZoom(), { animate: false });
          }
          if (activeMapMarker) {
            activeMapMarker.openPopup();
            activeMapMarker.getPopup()?.update();
          }
        }
      }, 150);
    });

    resultStatus.innerText = "Climate analysis completed";
    resultSummary.innerText =
      "Live weather and risk analysis generated successfully.";
    statusPill.innerText = "Analysis Complete";
  } catch (renderError) {
    console.error("Analysis dashboard rendering error:", renderError);
    loading.classList.add("hidden");
    analyzeBtn.disabled = false;
    analyzeBtn.textContent = "Analyze Climate Risk";
    showMessage(
      "Climate data was received, but an error occurred while rendering the dashboard.",
      "is-error"
    );
  }
}

function clearResults() {
  activeMapMarker = null;
  lastMapCoords = null;
  document.getElementById("city").value = "";
  document.getElementById("state").value = "";
  document.getElementById("country").value = "";
  document.getElementById("results").classList.add("hidden");
  document.getElementById("alert-box").classList.add("hidden");
  document.getElementById("message-box").classList.add("hidden");
  const emptyState = document.getElementById("analysis-empty-state");
  if (emptyState) emptyState.classList.remove("hidden");
}

window.useCurrentLocation = async function () {
  const messageBox = document.getElementById("message-box");
  if (!navigator.geolocation) {
    if (messageBox) {
      messageBox.textContent = "Geolocation is not supported by your browser.";
      messageBox.classList.remove("hidden", "is-success");
      messageBox.classList.add("is-error");
    }
    return;
  }

  navigator.geolocation.getCurrentPosition(
    async function (position) {
      const latitude = position.coords.latitude;
      const longitude = position.coords.longitude;

      try {
        const reverseGeocodeUrl = resolveBackendEndpoint("/reverse-geocode");
        const response = await fetch(reverseGeocodeUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ latitude, longitude }),
        });

        const data = await response.json();
        if (!response.ok || !data.success) {
          alert(data.message || "Unable to detect location.");
          return;
        }

        document.getElementById("city").value = data.city || "";
        document.getElementById("state").value = data.state || "";
        document.getElementById("country").value = data.country || "";
        getWeatherData();
      } catch (error) {
        console.error(error);
        alert("Unable to detect location.");
      }
    },
    function () {
      alert("Location permission denied.");
    }
  );
};

async function fetchAndRenderChart(lat, lon) {
  const chartUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max,temperature_2m_min&timezone=auto`;
  try {
    const res = await fetch(chartUrl);
    const data = await res.json();
    if (!data.daily || !data.daily.time) return;

    const dates = data.daily.time.map((d) => {
      const date = new Date(d);
      return date.toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
      });
    });

    const ctx = document.getElementById("temperatureChart");
    if (!ctx) return;

    if (temperatureChartInstance) temperatureChartInstance.destroy();
    const palette = getChartPalette();

    temperatureChartInstance = new Chart(ctx, {
      type: "line",
      data: {
        labels: dates,
        datasets: [
          {
            label: "Max Temp (°C)",
            data: data.daily.temperature_2m_max,
            borderColor: "#10b981",
            backgroundColor: "rgba(16, 185, 129, 0.12)",
            borderWidth: 2.5,
            tension: 0.4,
            fill: true,
          },
          {
            label: "Min Temp (°C)",
            data: data.daily.temperature_2m_min,
            borderColor: "#06b6d4",
            backgroundColor: "transparent",
            borderWidth: 2,
            tension: 0.4,
            borderDash: [5, 5],
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: {
          padding: {
            bottom: window.innerWidth <= 768 ? 14 : 4,
          },
        },
        plugins: getChartPlugins(palette),
        scales: {
          y: {
            grid: { color: palette.gridColor },
            ticks: { color: palette.tickColor },
          },
          x: {
            grid: { color: palette.gridColor },
            ticks: {
              color: palette.tickColor,
              autoSkip: false,
              maxRotation: window.innerWidth <= 768 ? 45 : 0,
              minRotation: window.innerWidth <= 768 ? 35 : 0,
              padding: window.innerWidth <= 768 ? 6 : 4,
              font: {
                size: window.innerWidth <= 480 ? 10 : 11,
              },
            },
          },
        },
      },
    });
  } catch (err) {
    console.error("Error fetching Open-Meteo chart data:", err);
  }
}

function getRecentSearches() {
  try {
    return JSON.parse(localStorage.getItem("recentSearches")) || [];
  } catch {
    return [];
  }
}

function saveRecentSearch(city, state, country) {
  if (!city || !state || !country) return;
  let searches = getRecentSearches().filter(
    (s) =>
      !(
        s.city.toLowerCase() === city.toLowerCase() &&
        s.state.toLowerCase() === state.toLowerCase() &&
        s.country.toLowerCase() === country.toLowerCase()
      )
  );
  searches.unshift({ city, state, country });
  searches = searches.slice(0, 5);
  localStorage.setItem("recentSearches", JSON.stringify(searches));
  displayRecentSearches();
}

function displayRecentSearches() {
  const container = document.getElementById("recent-search-list");
  if (!container) return;
  container.innerHTML = "";
  getRecentSearches().forEach((search) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "search-chip";
    button.innerText = `${search.city}, ${search.country}`;
    button.addEventListener("click", () => {
      document.getElementById("city").value = search.city;
      document.getElementById("state").value = search.state;
      document.getElementById("country").value = search.country;
      getWeatherData();
    });
    container.appendChild(button);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  displayRecentSearches();

  // History toggle & clear
  const toggleBtn = document.getElementById("toggle-history-btn");
  const wrapper = document.getElementById("recent-search-wrapper");
  const clearBtn = document.getElementById("clear-history-btn");

  if (toggleBtn && wrapper) {
    toggleBtn.addEventListener("click", () => {
      wrapper.classList.toggle("show-history");
      toggleBtn.innerText = wrapper.classList.contains("show-history")
        ? "Recent Searches ▲"
        : "Recent Searches ▼";
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      localStorage.removeItem("recentSearches");
      displayRecentSearches();
    });
  }

  // Quick preset city buttons
  document.querySelectorAll(".preset-city-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById("city").value = btn.dataset.city || "";
      document.getElementById("state").value = btn.dataset.state || "";
      document.getElementById("country").value = btn.dataset.country || "";
      getWeatherData();
    });
  });

  // Alert subscription form
  const subForm = document.getElementById("subscribe-form");
  if (subForm) {
    subForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const successMsg = document.getElementById("subscribe-success");
      successMsg.classList.remove("hidden");
      document.getElementById("subscribe-email").value = "";

      const dispatchLogsBox = document.getElementById("dispatch-logs-box");
      if (dispatchLogsBox) {
        const timeStr = new Date().toLocaleTimeString();
        const entry = document.createElement("div");
        entry.className = "log-entry success";
        entry.innerHTML = `[${timeStr}] <strong>SUBSCRIBER:</strong> Stream registered for simulated notifications.`;
        dispatchLogsBox.appendChild(entry);
        dispatchLogsBox.scrollTop = dispatchLogsBox.scrollHeight;
      }

      setTimeout(() => successMsg.classList.add("hidden"), 4000);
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

  // Default 7-day regional trend chart
  fetchAndRenderChart(20.5937, 78.9629);

  // Auto-run if query params were passed from landing page
  const params = new URLSearchParams(window.location.search);
  const qCity = params.get("city");
  const qState = params.get("state");
  const qCountry = params.get("country");
  if (qCity && qState && qCountry) {
    document.getElementById("city").value = qCity;
    document.getElementById("state").value = qState;
    document.getElementById("country").value = qCountry;
    getWeatherData();
  }
});

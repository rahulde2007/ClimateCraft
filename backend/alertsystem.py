from datetime import timedelta
import logging
import os
import requests

from dotenv import load_dotenv
from flask import (
    Flask,
    jsonify,
    request,
    send_from_directory
)
from flask_cors import CORS

load_dotenv()

logging.basicConfig(
    level=os.environ.get("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("climatecraft")

GIS_ALERTS_URL = os.environ.get("GIS_ALERTS_URL", "https://example.com/gis/alerts")

def fetch_gis_alert_data():
    """
    Fetches external GIS climate alert data.
    Returns (data, status_code).

    Behavior expected by tests:
      - requests.exceptions.ConnectionError -> (None, 503)
      - requests.exceptions.Timeout         -> (None, 504)
      - On success: (response.json() or response.text, response.status_code)
      - On other exceptions: (None, 500)
    """
    try:
        resp = requests.get(GIS_ALERTS_URL, timeout=10)
        resp.raise_for_status()
        try:
            data = resp.json()
        except ValueError:
            data = resp.text
        return data, resp.status_code

    except requests.exceptions.ConnectionError:
        logger.warning("GIS alert service connection error")
        return None, 503

    except requests.exceptions.Timeout:
        logger.warning("GIS alert service timed out")
        return None, 504

    except Exception as exc:
        logger.error("GIS alert service error: %s", exc)
        return None, 500

# =========================================================
# APP CONFIG
# =========================================================

app = Flask(__name__)

_session_secret = os.environ.get("FLASK_SECRET_KEY") or os.environ.get("SECRET_KEY")
if _session_secret:
    app.secret_key = _session_secret
    app.config.update(
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        PERMANENT_SESSION_LIFETIME=timedelta(hours=2),
    )

_cors_origins_env = os.environ.get("CORS_ORIGINS", "*").strip()
if _cors_origins_env == "*" or not _cors_origins_env:
    CORS(app)
else:
    _allowed_origins = [o.strip() for o in _cors_origins_env.split(",") if o.strip()]
    CORS(app, resources={r"/*": {"origins": _allowed_origins}})

BASE_DIR = os.path.dirname(
    os.path.dirname(
        os.path.abspath(__file__)
    )
)

FRONTEND_DIR = os.path.join(
    BASE_DIR,
    "frontend"
)

ASSETS_DIR = os.path.join(
    BASE_DIR,
    "assets"
)

from ai_chatbot.chatbot import handle_chatbot_request

# =========================================================
# FRONTEND ROUTES
# =========================================================

@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "service": "climatecraft"}), 200


@app.route("/")
def home():
    return send_from_directory(
        FRONTEND_DIR,
        "index.html"
    )


@app.route("/assets/<path:filename>")
def asset_files(filename):
    return send_from_directory(
        ASSETS_DIR,
        filename
    )


@app.route("/<path:filename>")
def frontend_files(filename):
    return send_from_directory(
        FRONTEND_DIR,
        filename
    )

# =========================================================
# THRESHOLDS
# =========================================================

FLOOD_RISK_THRESHOLD     = 0.65
HEAT_RISK_THRESHOLD      = 0.75
WILDFIRE_RISK_THRESHOLD  = 0.65
CYCLONE_RISK_THRESHOLD   = 0.60
DROUGHT_RISK_THRESHOLD   = 0.70


def _calculate_risks(temp_val, humid_val, rain_val, wind_val):
    """Compute normalized 0.0-1.0 risk scores for the five monitored hazards."""
    return {
        "flood_risk": round(
            min(1.0, (rain_val * 0.6 + humid_val * 0.3 + wind_val * 0.1) / 100),
            3,
        ),
        "heat_risk": round(
            min(1.0, (max(temp_val - 25, 0) * 2 + humid_val * 0.3) / 100),
            3,
        ),
        "wildfire_risk": round(
            min(
                1.0,
                (max(temp_val - 32, 0) * 1.5 + (100 - humid_val) * 0.5 + wind_val * 0.2) / 100,
            ),
            3,
        ),
        "cyclone_risk": round(
            min(1.0, (wind_val * 1.5 + rain_val * 0.5) / 100),
            3,
        ),
        "drought_risk": round(
            min(1.0, (max(temp_val - 28, 0) + (100 - humid_val)) / 100),
            3,
        ),
    }


def _risk_level(score):
    if score >= 0.6:
        return "HIGH"
    if score >= 0.3:
        return "MEDIUM"
    return "LOW"

# =========================================================
# GET LOCATION COORDINATES (Nominatim / OpenStreetMap)
# =========================================================

def get_coordinates(city, state, country):

    url = "https://nominatim.openstreetmap.org/search"
    headers = {"User-Agent": "ClimateCraft/1.0"}

    # Helper function to make the request
    def fetch_coords(params):
        try:
            resp = requests.get(url, params=params, headers=headers, timeout=20)
            data = resp.json()
            if data and len(data) > 0:
                location = data[0]
                return {
                    "latitude":  float(location["lat"]),
                    "longitude": float(location["lon"]),
                    "city":      location.get("display_name", city).split(",")[0].strip(),
                    "state":     state,
                    "country":   country
                }
        except Exception as e:
            logger.warning("Geocoding request failed: %s", e)
        return None

    # Attempt 1: Free text search (most robust for Nominatim)
    query_parts = [city]
    if state: query_parts.append(state)
    if country: query_parts.append(country)
    query = ", ".join(query_parts)
    
    logger.debug("Geocoding attempt 1: q='%s'", query)
    loc_data = fetch_coords({"q": query, "format": "json", "limit": 1})
    if loc_data:
        logger.debug("Successfully geocoded: %s -> (%s, %s)", loc_data["city"], loc_data["latitude"], loc_data["longitude"])
        return loc_data

    # Attempt 2: Structured search (city)
    if state:
        loc_data = fetch_coords({"city": city, "state": state, "country": country, "format": "json", "limit": 1})
        if loc_data:
            return loc_data

    # Attempt 3: Structured search (town)
    if state:
        loc_data = fetch_coords({"town": city, "state": state, "country": country, "format": "json", "limit": 1})
        if loc_data:
            return loc_data

    # Attempt 4: Fallback (if no state, or if all above failed and we want to try ignoring state)
    if not state:
        fallback_query = f"{city}, {country}"
        loc_data = fetch_coords({"q": fallback_query, "format": "json", "limit": 1})
        if loc_data:
            return loc_data

    logger.info("All geocoding attempts failed for %s, %s, %s", city, state, country)
    return None

# =========================================================
# GIS ALERT DATA ENDPOINT
# =========================================================

@app.route("/gis-alerts", methods=["GET"])
def gis_alerts():
    data, status_code = fetch_gis_alert_data()
    if status_code == 200:
        return jsonify({"success": True, "alerts": data}), 200
    if status_code == 504:
        return jsonify({"success": False, "message": "External GIS service timed out."}), 504
    if status_code == 503:
        return jsonify({"success": False, "message": "External GIS service is unavailable."}), 503
    return jsonify({"success": False, "message": "Failed to fetch GIS alerts."}), 500

# =========================================================
# WEATHER API
# =========================================================

@app.route("/weather", methods=["POST"])
def get_weather_insights():

    try:

        payload = request.get_json(silent=True) or {}

        city = str(payload.get("city", "")).strip()
        state = str(payload.get("state", "")).strip()
        country = str(payload.get("country", "")).strip()

        if not city or not state or not country:

            return jsonify({
                "success": False,
                "message": "Please fill all fields."
            }), 400

        api_key = os.environ.get("OPENWEATHER_API_KEY")

        if not api_key:
            logger.error("OPENWEATHER_API_KEY missing")

            return jsonify({
                "success": False,
                "message": "Weather service configuration error."
            }), 500

# ----------------------------------------------------
# STEP 1: Convert city → coordinates
# ----------------------------------------------------

        geo_response = requests.get(
            "https://api.openweathermap.org/geo/1.0/direct",
            params={
                "q": f"{city},{state},{country}",
                "limit": 1,
                "appid": api_key
            },
            timeout=15
        )

        geo_response.raise_for_status()

        geo_data = geo_response.json()

        if geo_data:
            lat = geo_data[0]["lat"]
            lon = geo_data[0]["lon"]
            resolved_city = geo_data[0].get("name", city)
            resolved_state = geo_data[0].get("state", state)
            resolved_country = geo_data[0].get("country", country)
        else:
            fallback_loc = get_coordinates(city, state, country)
            if not fallback_loc:
                return jsonify({
                    "success": False,
                    "message": "Location not found."
                }), 404
            lat = fallback_loc["latitude"]
            lon = fallback_loc["longitude"]
            resolved_city = fallback_loc["city"]
            resolved_state = fallback_loc["state"]
            resolved_country = fallback_loc["country"]

        # ----------------------------------------------------
        # STEP 2: Current weather
        # ----------------------------------------------------

        weather_response = requests.get(
            "https://api.openweathermap.org/data/2.5/weather",
            params={
                "lat": lat,
                "lon": lon,
                "units": "metric",
                "appid": api_key
            },
            timeout=15
        )

        weather_response.raise_for_status()

        weather_data = weather_response.json()

        temp_val = weather_data["main"]["temp"]
        humid_val = weather_data["main"]["humidity"]

        wind_val = round(
            weather_data["wind"]["speed"] * 3.6,
            1
        )

        rain_val = (
            weather_data.get("rain", {}).get("1h")
            or weather_data.get("rain", {}).get("3h")
            or 0
        )

        # ----------------------------------------------------
        # STEP 3: Forecast
        # ----------------------------------------------------

        forecast_response = requests.get(
            "https://api.openweathermap.org/data/2.5/forecast",
            params={
                "lat": lat,
                "lon": lon,
                "units": "metric",
                "appid": api_key
            },
            timeout=15
        )

        forecast_response.raise_for_status()

        forecast_data = forecast_response.json()

        # ----------------------------------------------------
        # RISK CALCULATIONS
        # ----------------------------------------------------

        current_risks = _calculate_risks(temp_val, humid_val, rain_val, wind_val)
        flood_risk_metric = current_risks["flood_risk"]
        heat_risk_metric = current_risks["heat_risk"]
        wildfire_risk_metric = current_risks["wildfire_risk"]
        cyclone_risk_metric = current_risks["cyclone_risk"]
        drought_risk_metric = current_risks["drought_risk"]

        # ----------------------------------------------------
        # ALERTS
        # ----------------------------------------------------

        calculated_alerts = []

        if flood_risk_metric >= FLOOD_RISK_THRESHOLD:
            calculated_alerts.append(
                "⚠ High Flood Risk Detected"
            )

        if heat_risk_metric >= HEAT_RISK_THRESHOLD:
            calculated_alerts.append(
                "🔥 Heatwave Conditions Possible"
            )

        if wildfire_risk_metric >= WILDFIRE_RISK_THRESHOLD:
            calculated_alerts.append(
                "🌲 Elevated Wildfire Risk"
            )

        if cyclone_risk_metric >= CYCLONE_RISK_THRESHOLD:
            calculated_alerts.append(
                "🌀 Cyclone Risk Detected"
            )

        if drought_risk_metric >= DROUGHT_RISK_THRESHOLD:
            calculated_alerts.append(
                "☀ Drought Conditions Possible"
            )

        if not calculated_alerts:
            calculated_alerts.append(
                "✅ No major climate threats detected."
            )

        # ----------------------------------------------------
        # FORECAST GENERATION
        # ----------------------------------------------------

        forecast = []

        forecast_items = forecast_data.get("list", [])

        for item in forecast_items[::8][:5]:

            day_temp = item["main"]["temp"]
            day_humidity = item["main"]["humidity"]

            day_rain = (
                item.get("rain", {})
                .get("3h", 0)
            )

            day_wind = round(
                item["wind"]["speed"] * 3.6,
                1
            )

            forecast.append({
                "date": item["dt_txt"],
                "temperature": round(day_temp, 1),
                "humidity": day_humidity,
                "rainfall": round(day_rain, 1),
                "wind_speed": day_wind,
                "risks": _calculate_risks(day_temp, day_humidity, day_rain, day_wind),
            })

        return jsonify({

            "success": True,

            "location": {
                "city": resolved_city,
                "state": resolved_state,
                "country": resolved_country,
                "latitude": lat,
                "longitude": lon
            },

            "weather": {
                "temperature": temp_val,
                "humidity": humid_val,
                "rainfall": rain_val,
                "wind_speed": wind_val
            },

            "risks": {
                "flood_risk": flood_risk_metric,
                "flood_risk_confidence": round(flood_risk_metric * 100, 1),
                "flood_risk_level": _risk_level(flood_risk_metric),
                "heat_risk": heat_risk_metric,
                "heat_risk_confidence": round(heat_risk_metric * 100, 1),
                "heat_risk_level": _risk_level(heat_risk_metric),
                "wildfire_risk": wildfire_risk_metric,
                "wildfire_risk_confidence": round(wildfire_risk_metric * 100, 1),
                "wildfire_risk_level": _risk_level(wildfire_risk_metric),
                "cyclone_risk": cyclone_risk_metric,
                "cyclone_risk_confidence": round(cyclone_risk_metric * 100, 1),
                "cyclone_risk_level": _risk_level(cyclone_risk_metric),
                "drought_risk": drought_risk_metric,
                "drought_risk_confidence": round(drought_risk_metric * 100, 1),
                "drought_risk_level": _risk_level(drought_risk_metric),
            },

            "forecast": forecast,

            "alerts": calculated_alerts,
        })

    except requests.exceptions.Timeout:
        logger.warning("Weather upstream request timed out")
        return jsonify({"success": False, "message": "Weather service timed out."}), 504

    except requests.exceptions.HTTPError as http_err:
        status = http_err.response.status_code if http_err.response is not None else 502
        logger.error("Weather upstream HTTP error (%s)", status)
        if status == 401:
            return jsonify({"success": False, "message": "Weather API authentication failed."}), 502
        return jsonify({"success": False, "message": "Weather upstream service error."}), 502

    except requests.exceptions.RequestException as req_err:
        logger.error("Weather upstream connection error: %s", req_err)
        return jsonify({"success": False, "message": "Weather service unavailable."}), 503

    except Exception as general_err:
        logger.exception("Weather Route Error: %s", general_err)
        return jsonify({"success": False, "message": "Internal server error."}), 500

@app.route("/reverse-geocode", methods=["POST"])
def reverse_geocode():

    try:

        data = request.get_json(silent=True) or {}

        latitude = data.get("latitude")
        longitude = data.get("longitude")

        if latitude is None or longitude is None:

            return jsonify({
                "success": False,
                "message":
                "Latitude and longitude are required."
            }), 400

        api_key = os.environ.get(
            "OPENWEATHER_API_KEY"
        )

        if not api_key:
            logger.error("OPENWEATHER_API_KEY missing for reverse-geocode")
            return jsonify({
                "success": False,
                "message": "Weather service configuration error."
            }), 500

        response = requests.get(
            "https://api.openweathermap.org/geo/1.0/reverse",
            params={
                "lat": latitude,
                "lon": longitude,
                "limit": 1,
                "appid": api_key
            },
            timeout=20
        )

        if response.status_code != 200:

            return jsonify({
                "success": False,
                "message":
                "Reverse geocoding failed."
            }), 502

        result = response.json()

        if not result:

            return jsonify({
                "success": False,
                "message":
                "Location not found."
            }), 404

        location = result[0]

        return jsonify({

            "success": True,

            "city":
            location.get("name", ""),

            "state":
            location.get("state", ""),

            "country":
            location.get("country", "")

        }), 200

    except requests.exceptions.Timeout:
        logger.warning("Reverse geocoding timed out")
        return jsonify({"success": False, "message": "Reverse geocoding timed out."}), 504

    except Exception as exc:
        logger.exception("Reverse geocode error: %s", exc)
        return jsonify({
            "success": False,
            "message":
            "Reverse geocoding failed."
        }), 500

@app.route("/city-suggestions", methods=["GET"])
def city_suggestions():

    query = request.args.get("q", "").strip()

    if len(query) < 2:
        return jsonify([])

    try:
        nominatim_params = {
            "q": query,
            "format": "json",
            "addressdetails": 1,
            "limit": 5,
        }
        country_code = request.args.get("country", "").strip()
        if country_code:
            nominatim_params["countrycodes"] = country_code

        response = requests.get(
            "https://nominatim.openstreetmap.org/search",
            params=nominatim_params,
            headers={
                "User-Agent": "ClimateCraft/1.0"
            },
            timeout=10
        )

        response.raise_for_status()
        data = response.json()

        suggestions = []

        for item in data:
            address = item.get("address", {})

            if not (
                address.get("city")
                or address.get("town")
                or address.get("village")
                or address.get("municipality")
            ):
                continue

            city_name = (
                address.get("city")
                or address.get("town")
                or address.get("village")
                or address.get("municipality")
            )

            suggestions.append({
                "city": city_name,
                "state": address.get("state", ""),
                "country": address.get("country", "")
            })

        suggestions.sort(
            key=lambda x: (
                not x["city"].lower().startswith(query.lower()),
                x["city"].lower()
            )
        )

        return jsonify(suggestions)

    except Exception as e:
        logger.warning("City Suggestions Error: %s", e)
        return jsonify([])
    
# =========================================================
# CHATBOT API
# =========================================================

@app.route("/chatbot", methods=["POST"])
def chatbot():

    try:
        data = request.get_json(silent=True) or {}
        payload, status = handle_chatbot_request(data)
        return jsonify(payload), status

    except Exception as exc:
        logger.exception("Chatbot error: %s", exc)
        return jsonify({
            "success": False,
            "message":
            "Chatbot unavailable."
        }), 500

# =========================================================
# LOCAL RUN
# =========================================================

if __name__ == "__main__":

    port = int(
        os.environ.get(
            "PORT",
            5000
        )
    )
    debug_mode = os.environ.get("FLASK_DEBUG", "false").lower() == "true"

    app.run(
        host="0.0.0.0",
        port=port,
        debug=debug_mode
    )

"""Fallback Web Search (DuckDuckGo / SearXNG) + Live Weather (Open-Meteo) for offline/custom models."""
from __future__ import annotations

from typing import Any, Dict, List
from urllib.parse import urlparse

import httpx

from src.agent.security import scrub_pii, validate_safe_external_url


async def fetch_weather(location: str) -> Dict[str, Any]:
    """Fetch live weather & 3-day forecast using free, no-key Open-Meteo API."""
    city = scrub_pii(location or "Yangon, Myanmar").strip()[:80]
    async with httpx.AsyncClient(timeout=10.0) as client:
        geo = await client.get(
            "https://geocoding-api.open-meteo.com/v1/search",
            params={"name": city.split(",")[0].strip(), "count": 1, "language": "en"},
        )
        geo_data = geo.json()
        results = geo_data.get("results") or []
        if not results:
            return {"error": f"Could not find location '{city}'."}
        place = results[0]
        lat, lon = place["latitude"], place["longitude"]

        weather_resp = await client.get(
            "https://api.open-meteo.com/v1/forecast",
            params={
                "latitude": lat,
                "longitude": lon,
                "current": "temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,weather_code",
                "daily": "temperature_2m_max,temperature_2m_min,precipitation_probability_max",
                "timezone": "auto",
                "forecast_days": 3,
            },
        )
        w = weather_resp.json()
        return {
            "location": f"{place.get('name')}, {place.get('country', '')}".strip(", "),
            "timezone": w.get("timezone"),
            "current": w.get("current", {}),
            "daily": w.get("daily", {}),
        }


async def fallback_web_search(
    query: str,
    *,
    mode: str = "duckduckgo",
    searxng_url: str | None = None,
    max_results: int = 5,
) -> List[Dict[str, str]]:
    """Fallback web search for Offline/Local/Custom models when provider-native search is unavailable."""
    safe_query = scrub_pii(query).strip()[:200]
    if not safe_query or mode == "disabled":
        return []

    if mode == "searxng" and searxng_url:
        ok, err = validate_safe_external_url(searxng_url)
        if not ok:
            return [{"title": "Search blocked", "url": "", "domain": "", "snippet": err}]
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.get(
                f"{searxng_url.rstrip('/')}/search",
                params={"q": safe_query, "format": "json"},
            )
            data = resp.json()
            out: List[Dict[str, str]] = []
            for item in (data.get("results") or [])[:max_results]:
                url = str(item.get("url", ""))
                out.append(
                    {
                        "title": str(item.get("title", ""))[:140],
                        "url": url,
                        "domain": urlparse(url).netloc.replace("www.", ""),
                        "snippet": str(item.get("content", ""))[:260],
                    }
                )
            return out

    # Default: DuckDuckGo (no API key required)
    try:
        from duckduckgo_search import DDGS

        results: List[Dict[str, str]] = []
        with DDGS() as ddgs:
            for item in ddgs.text(safe_query, max_results=max_results):
                url = str(item.get("href", ""))
                results.append(
                    {
                        "title": str(item.get("title", ""))[:140],
                        "url": url,
                        "domain": urlparse(url).netloc.replace("www.", ""),
                        "snippet": str(item.get("body", ""))[:260],
                    }
                )
        return results
    except Exception as exc:
        return [{"title": "Web search unavailable", "url": "", "domain": "", "snippet": str(exc)}]

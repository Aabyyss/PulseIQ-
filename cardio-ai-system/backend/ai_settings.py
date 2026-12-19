"""The doctor's AI provider choice and API keys, kept on this server.

Stored as a small JSON file beside the other local data
(``backend/data/ai_settings.json``, override with ``PULSEIQ_AI_SETTINGS``),
which is already outside version control. The file is written with owner-only
permissions where the platform supports them and atomically, so a crash cannot
leave half a key on disk.

Security rules that the rest of the app relies on:

* A saved key is never returned to the browser. ``public_view`` reports only
  whether a key exists, where it came from, and the last four characters of a
  saved key.
* Keys are kept per provider (``gemini``, ``openai``), so switching provider
  does not wipe the other one.
* An OpenAI-compatible base URL must use ``https://`` (or ``http://localhost``
  / ``http://127.0.0.1``), so a saved key is never sent in clear text to an
  arbitrary host.
* With no saved file the defaults reproduce the original zero-configuration
  behaviour: auto-detect Ollama, then a Gemini key from the environment, then
  the built-in rule engine.
"""

from __future__ import annotations

import json
import os
import tempfile
from pathlib import Path

PROVIDERS = ("auto", "local", "ollama", "gemini", "openai")
KEYED_PROVIDERS = ("gemini", "openai")

_DEFAULT_PATH = Path(__file__).resolve().parent / "data" / "ai_settings.json"


def _path() -> Path:
    override = os.environ.get("PULSEIQ_AI_SETTINGS", "").strip()
    return Path(override) if override else _DEFAULT_PATH


def _blank() -> dict:
    return {"provider": "auto", "model": "", "base_url": "", "keys": {}}


def load() -> dict:
    """The saved settings, or the defaults when nothing valid is stored."""
    data = _blank()
    try:
        raw = json.loads(_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return data
    if not isinstance(raw, dict):
        return data
    if raw.get("provider") in PROVIDERS:
        data["provider"] = raw["provider"]
    for field in ("model", "base_url"):
        if isinstance(raw.get(field), str):
            data[field] = raw[field].strip()
    keys = raw.get("keys")
    if isinstance(keys, dict):
        for provider in KEYED_PROVIDERS:
            value = keys.get(provider)
            if isinstance(value, str) and value.strip():
                data["keys"][provider] = value.strip()
    return data


def _clean_model(model: str) -> str:
    cleaned = (model or "").strip()
    if len(cleaned) > 120 or any(ord(ch) < 32 for ch in cleaned):
        raise ValueError("Model name is not valid.")
    return cleaned


def _clean_url(url: str) -> str:
    cleaned = (url or "").strip().rstrip("/")
    if not cleaned:
        return ""
    if len(cleaned) > 300 or any(ch.isspace() for ch in cleaned):
        raise ValueError("Base URL is not valid.")
    if not (
        cleaned.startswith("https://")
        or cleaned.startswith("http://localhost")
        or cleaned.startswith("http://127.0.0.1")
    ):
        raise ValueError("Base URL must start with https:// (or http://localhost for a local server).")
    return cleaned


def _clean_key(api_key: str) -> str:
    cleaned = (api_key or "").strip()
    if not cleaned:
        return ""
    if len(cleaned) > 600 or any(ch.isspace() for ch in cleaned):
        raise ValueError("API key is not valid.")
    return cleaned


def _write(data: dict) -> None:
    target = _path()
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, temp_name = tempfile.mkstemp(dir=str(target.parent), prefix="ai_settings.", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(data, handle, indent=2)
        try:
            os.chmod(temp_name, 0o600)
        except OSError:
            pass  # Windows: the file sits inside the user's own data directory
        os.replace(temp_name, target)
    except Exception:
        try:
            os.unlink(temp_name)
        except OSError:
            pass
        raise


def save(
    *,
    provider: str,
    model: str = "",
    base_url: str = "",
    api_key: str | None = None,
    clear_key: bool = False,
) -> dict:
    """Store the doctor's choice. An empty ``api_key`` keeps a saved key."""
    if provider not in PROVIDERS:
        raise ValueError("Unknown provider.")
    data = load()
    data["provider"] = provider
    data["model"] = _clean_model(model)
    data["base_url"] = _clean_url(base_url)

    supplied_key = _clean_key(api_key or "")
    if supplied_key and provider not in KEYED_PROVIDERS:
        raise ValueError("Choose Gemini or an OpenAI-compatible provider to save a key.")
    if provider in KEYED_PROVIDERS:
        if clear_key:
            data["keys"].pop(provider, None)
        elif supplied_key:
            data["keys"][provider] = supplied_key

    _write(data)
    return data


def public_view(effective_provider: str) -> dict:
    """What the settings screen may see — never a key, only whether one exists."""
    data = load()

    def describe(provider: str, env_var: str, saved: str) -> dict:
        from_env = os.getenv(env_var, "").strip()
        return {
            "configured": bool(saved or from_env),
            "source": "saved" if saved else ("environment" if from_env else ""),
            # The env key is not echoed at all; a saved key shows only its tail.
            "hint": f"…{saved[-4:]}" if len(saved) >= 4 else ("saved" if saved else ""),
        }

    keys = data.get("keys") or {}
    return {
        "provider": data["provider"],
        "effective_provider": effective_provider,
        "model": data["model"],
        "base_url": data["base_url"],
        "keys": {
            "gemini": describe("gemini", "GEMINI_API_KEY", keys.get("gemini", "")),
            "openai": describe("openai", "OPENAI_API_KEY", keys.get("openai", "")),
        },
    }

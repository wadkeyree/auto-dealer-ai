"""Local browser tests only. Never forward requests to billable providers."""
import os

import uvicorn

from app import acquisition, workflows
from app.main import app


def fixture_price(request, key):
    assert key == "fixture"
    return None if request.zip == "00000" else 1300000


def fixture_ai(config, dealer_id, facts, prompt=None, *, photo=None):
    if photo:
        return "simulated", "Fixture photo review. Check panel alignment.", {}
    if prompt:
        return "simulated", "Fixture listing text", {}
    return "simulated", "Fixture commentary: verify the repair quote.", {}


if __name__ == "__main__":
    os.environ.update(ENABLE_PHOTO_REVIEW="true", OPENAI_API_KEY="fixture", OPENAI_MODEL="fixture", DAILY_AI_CALLS="5", MARKETCHECK_API_KEY="fixture", DAILY_MARKET_CHECKS="2")
    acquisition.predict = fixture_price
    workflows.assistant = fixture_ai
    uvicorn.run(app, host="127.0.0.1", port=8193, log_level="warning")

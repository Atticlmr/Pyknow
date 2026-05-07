import json
from app.services.user_service import get_user, UserService


def handler(user_id):
    service = UserService()
    validate_request(user_id)
    payload = get_user(user_id)
    return json.dumps(payload)


def validate_request(user_id):
    if user_id <= 0:
        raise ValueError("invalid user id")

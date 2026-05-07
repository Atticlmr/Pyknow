from app.models.user import User


class UserService:
    def load(self, user_id):
        return User.find(user_id)


def get_user(user_id):
    service = UserService()
    return service.load(user_id)

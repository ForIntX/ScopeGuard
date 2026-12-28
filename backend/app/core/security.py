from datetime import UTC, datetime, timedelta
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pwdlib import PasswordHash
from sqlalchemy.orm import Session

from app.db.session import get_session
from app.models.user import User

passwords = PasswordHash.recommended()
bearer = HTTPBearer(auto_error=False)


def signing_key(request: Request) -> str:
    secret = request.app.state.settings.jwt_secret
    if not secret or len(secret.get_secret_value()) < 32:
        raise HTTPException(503, "JWT_SECRET ayarlanmalı ve en az 32 karakter olmalı.")
    return secret.get_secret_value()


def create_token(user: User, request: Request) -> str:
    now = datetime.now(UTC)
    return jwt.encode(
        {"sub": str(user.id), "iat": now, "exp": now + timedelta(hours=8), "iss": "scopeguard"},
        signing_key(request),
        algorithm="HS256",
    )


def current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    session: Session = Depends(get_session),
) -> User:
    if not credentials:
        raise HTTPException(401, "Devam etmek için giriş yapın.")
    try:
        payload = jwt.decode(
            credentials.credentials,
            signing_key(request),
            algorithms=["HS256"],
            issuer="scopeguard",
            options={"require": ["sub", "exp", "iat", "iss"]},
        )
        user = session.get(User, UUID(payload["sub"]))
    except (jwt.InvalidTokenError, ValueError, TypeError):
        raise HTTPException(401, "Oturumunuz geçersiz veya süresi dolmuş.") from None
    if not user or not user.is_active:
        raise HTTPException(401, "Oturumunuz geçersiz veya süresi dolmuş.")
    return user


def require_manager(user: User = Depends(current_user)) -> User:
    if user.role not in {"admin", "manager"}:
        raise HTTPException(403, "Bu işlem için yönetici yetkisi gerekli.")
    return user


def require_admin(user: User = Depends(current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(403, "Bu işlem için admin yetkisi gerekli.")
    return user

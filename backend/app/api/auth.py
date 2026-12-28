from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import create_token, current_user, passwords, signing_key
from app.db.session import get_session
from app.models import User
from app.schemas.workspace import LoginInput, RegisterInput, TokenResponse, UserResponse

router = APIRouter(prefix="/auth", tags=["Authentication"])
dummy_hash = passwords.hash("scopeguard-login-timing-placeholder")


@router.get("/status")
def status(session: Session = Depends(get_session)) -> dict:
    return {"setup_required": session.scalar(select(func.count()).select_from(User)) == 0}


@router.post("/register", response_model=TokenResponse, status_code=201)
def register(data: RegisterInput, request: Request, session: Session = Depends(get_session)):
    signing_key(request)
    hashed = passwords.hash(data.password)
    # Serialize bootstrap so simultaneous signups cannot both become admin.
    session.execute(text("SELECT pg_advisory_xact_lock(73462120)"))
    first = session.scalar(select(func.count()).select_from(User)) == 0
    user = User(
        name=data.name,
        email=str(data.email).lower(),
        password_hash=hashed,
        role="admin" if first else "developer",
    )
    session.add(user)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(409, "Bu e-posta adresi zaten kayıtlı.") from None
    return TokenResponse(
        access_token=create_token(user, request), user=UserResponse.model_validate(user)
    )


@router.post("/login", response_model=TokenResponse)
def login(data: LoginInput, request: Request, session: Session = Depends(get_session)):
    user = session.scalar(select(User).where(User.email == str(data.email).lower()))
    valid = passwords.verify(data.password, user.password_hash if user else dummy_hash)
    if not user or not valid or not user.is_active:
        raise HTTPException(401, "E-posta veya parola hatalı.")
    return TokenResponse(
        access_token=create_token(user, request), user=UserResponse.model_validate(user)
    )


@router.get("/me", response_model=UserResponse)
def me(user: User = Depends(current_user)):
    return user

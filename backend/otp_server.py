"""
SKILL-FORGE AI — FastAPI OTP Authentication Backend.
Supports real Gmail/SMTP delivery when SMTP_USER/SMTP_PASS are set,
plus configurable demo OTP mode for zero-cost testing.
"""
from __future__ import annotations

import hashlib
import hmac
import os
import secrets
import smtplib
import time
from email.message import EmailMessage
from typing import Dict

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

OTP_TTL_SECONDS = 300
MAX_ATTEMPTS = 5
OTP_SECRET = os.environ.get("OTP_SECRET", secrets.token_hex(32))
ALLOW_DEMO_OTP = os.environ.get("ALLOW_DEMO_OTP", "true").lower() == "true"

app = FastAPI(title="SKILL-FORGE OTP Auth Backend", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory OTP store: email -> {otp_hash, expires_at, attempts}
otp_store: Dict[str, dict] = {}


class OTPRequest(BaseModel):
    email: str


class OTPVerify(BaseModel):
    email: str
    otp: str


def _hash_otp(email: str, otp: str) -> str:
    return hmac.new(
        OTP_SECRET.encode("utf-8"),
        f"{email.lower()}:{otp}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def _send_smtp_email(to_email: str, otp: str) -> bool:
    smtp_user = os.environ.get("SMTP_USER", "").strip()
    smtp_pass = os.environ.get("SMTP_PASS", "").strip()
    smtp_host = os.environ.get("SMTP_HOST", "smtp.gmail.com")
    smtp_port = int(os.environ.get("SMTP_PORT", "587"))
    if not smtp_user or not smtp_pass:
        return False

    msg = EmailMessage()
    msg["Subject"] = "SKILL-FORGE AI — Your Verification OTP"
    msg["From"] = smtp_user
    msg["To"] = to_email
    msg.set_content(f"Your SKILL-FORGE AI verification code is: {otp}\nValid for 5 minutes.")

    with smtplib.SMTP(smtp_host, smtp_port, timeout=15) as server:
        server.starttls()
        server.login(smtp_user, smtp_pass)
        server.send_message(msg)
    return True


@app.get("/health")
async def health() -> dict:
    return {"status": "ok", "service": "skill-forge-otp"}


@app.post("/api/otp/request")
async def request_otp(req: OTPRequest) -> dict:
    email = req.email.strip().lower()
    if "@" not in email or "." not in email:
        raise HTTPException(status_code=400, detail="Invalid email address")

    otp = f"{secrets.randbelow(900000) + 100000}"
    otp_store[email] = {
        "otp_hash": _hash_otp(email, otp),
        "expires_at": time.time() + OTP_TTL_SECONDS,
        "attempts": 0,
    }

    sent_email = False
    try:
        sent_email = _send_smtp_email(email, otp)
    except Exception as exc:
        if not ALLOW_DEMO_OTP:
            raise HTTPException(status_code=500, detail=f"SMTP send failed: {exc}") from exc

    resp = {
        "status": "sent",
        "email": email,
        "expires_in": OTP_TTL_SECONDS,
        "delivery": "smtp" if sent_email else "demo_response",
    }
    if not sent_email and ALLOW_DEMO_OTP:
        resp["demo_otp"] = otp
    return resp


@app.post("/api/otp/verify")
async def verify_otp(req: OTPVerify) -> dict:
    email = req.email.strip().lower()
    rec = otp_store.get(email)
    if not rec:
        raise HTTPException(status_code=400, detail="No active OTP for this email. Request a new one.")

    if time.time() > rec["expires_at"]:
        otp_store.pop(email, None)
        raise HTTPException(status_code=400, detail="OTP expired. Request a new code.")

    rec["attempts"] += 1
    if rec["attempts"] > MAX_ATTEMPTS:
        otp_store.pop(email, None)
        raise HTTPException(status_code=429, detail="Too many invalid attempts. Request a new OTP.")

    candidate_hash = _hash_otp(email, req.otp.strip())
    if not hmac.compare_digest(candidate_hash, rec["otp_hash"]):
        raise HTTPException(status_code=401, detail="Invalid OTP code.")

    otp_store.pop(email, None)
    session_token = hmac.new(
        OTP_SECRET.encode("utf-8"),
        f"verified:{email}:{int(time.time())}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return {"verified": True, "email": email, "session_token": session_token}

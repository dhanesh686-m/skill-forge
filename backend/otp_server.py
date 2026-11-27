"""
SKILL-FORGE AI — Unified OTP Auth + Event-Driven Mail Notification Backend.
"""
from __future__ import annotations

import hashlib
import hmac
import os
import secrets
import time
from typing import Dict, List, Optional

from fastapi import BackgroundTasks, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from backend.mail_service import MailService

OTP_TTL_SECONDS = 300
MAX_ATTEMPTS = 5
OTP_SECRET = os.environ.get("OTP_SECRET", secrets.token_hex(32))
ALLOW_DEMO_OTP = os.environ.get("ALLOW_DEMO_OTP", "true").lower() == "true"

app = FastAPI(title="SKILL-FORGE Auth & Mail Server", version="2.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

mail_service = MailService()
otp_store: Dict[str, dict] = {}


class OTPRequest(BaseModel):
    email: str


class OTPVerify(BaseModel):
    email: str
    otp: str


class MailEvent(BaseModel):
    event: str
    recipients: List[str]
    payload: Dict[str, str | int | float] = {}


class DigestRequest(BaseModel):
    recipients: List[str]
    open_jobs: int = 0
    pending_apps: int = 0
    open_issues: int = 0


def _hash_otp(email: str, otp: str) -> str:
    return hmac.new(
        OTP_SECRET.encode("utf-8"),
        f"{email.lower()}:{otp}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def _format_event_email(event: str, p: Dict) -> tuple[str, str]:
    templates = {
        "WELCOME": (
            "Welcome to SKILL-FORGE AI",
            f"Hi {p.get('name', 'there')},\nYour {p.get('role', 'CANDIDATE')} account is verified and active.",
        ),
        "NEW_JOB": (
            f"New Role Posted: {p.get('title', 'Job Opening')} at {p.get('company', '')}",
            f"A new {p.get('type', '')} role '{p.get('title', '')}' at {p.get('company', '')} ({p.get('location', 'Remote')}) is now live on SKILL-FORGE AI.",
        ),
        "JOB_POSTED": (
            f"Job Published: {p.get('title', '')}",
            f"Your listing '{p.get('title', '')}' at {p.get('company', '')} is now live for candidates.",
        ),
        "JOB_APPLIED": (
            f"Application Confirmed: {p.get('title', '')}",
            f"You applied to '{p.get('title', '')}' at {p.get('company', '')}.\nYour semantic ATS Match Score: {p.get('score', '--')}%.",
        ),
        "NEW_APPLICANT": (
            f"New Applicant ({p.get('score', '--')}% ATS): {p.get('title', '')}",
            f"{p.get('candidate_name', 'A candidate')} ({p.get('candidate_email', '')}) applied to '{p.get('title', '')}' with {p.get('score', '--')}% ATS match.",
        ),
        "APPLICATION_STATUS": (
            f"Application Update: {p.get('status', '')} — {p.get('title', '')}",
            f"Your application for '{p.get('title', '')}' has been updated to: {p.get('status', '')}.",
        ),
        "ISSUE_REPORTED": (
            f"[Admin Alert] New {p.get('issue_type', 'ISSUE')} Report ({p.get('issue_id', '')})",
            f"Reported by: {p.get('reporter', '')}\nDetails: {p.get('description', '')}",
        ),
        "ISSUE_UPDATED": (
            f"Report {p.get('issue_id', '')} Updated: {p.get('status', '')}",
            f"Your reported issue ({p.get('issue_id', '')}) status is now: {p.get('status', '')}.",
        ),
        "ACCOUNT_STATUS": (
            f"Account Status Changed: {p.get('status', '')}",
            f"Your SKILL-FORGE AI account status has been updated to {p.get('status', '')} by Platform Admin.",
        ),
        "JOB_MODERATED": (
            f"Listing Removed by Admin: {p.get('title', '')}",
            f"Your job listing '{p.get('title', '')}' was removed during platform moderation.",
        ),
        "PASSWORD_RESET": (
            "Password Reset Confirmed — SKILL-FORGE AI",
            f"Hi {p.get('name', 'there')},\nYour SKILL-FORGE AI account password was successfully reset via OTP verification.\nIf you did not initiate this change, contact Platform Admin immediately.",
        ),
    }
    return templates.get(event, (f"SKILL-FORGE Update: {event}", str(p)))


@app.get("/health")
async def health() -> dict:
    return {"status": "ok", "service": "skill-forge-auth-mail", "outbox_count": len(mail_service.outbox)}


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

    rec = mail_service.send_mail(
        email,
        "SKILL-FORGE AI — Your Verification OTP",
        f"Your SKILL-FORGE AI verification code is: {otp}\nValid for 5 minutes.",
        event="OTP_VERIFICATION",
    )

    resp = {
        "status": "sent",
        "email": email,
        "expires_in": OTP_TTL_SECONDS,
        "delivery": rec["delivery"],
    }
    if rec["delivery"] != "smtp_sent" and ALLOW_DEMO_OTP:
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


@app.post("/api/mail/notify")
async def notify_event(req: MailEvent, background_tasks: BackgroundTasks) -> dict:
    subject, body = _format_event_email(req.event, req.payload)
    dispatched = []
    for r in req.recipients:
        email = r.strip().lower()
        if "@" in email:
            rec = mail_service.send_mail(email, subject, body, event=req.event)
            dispatched.append(rec)
    return {"queued": len(dispatched), "event": req.event, "records": dispatched}


@app.post("/api/mail/digest")
async def send_digest(req: DigestRequest) -> dict:
    subject = "SKILL-FORGE AI — Regular Platform Digest"
    body = (
        f"Regular Update Summary:\n"
        f"- Open Jobs: {req.open_jobs}\n"
        f"- Active Applications: {req.pending_apps}\n"
        f"- Open Reported Issues: {req.open_issues}\n"
    )
    sent = [mail_service.send_mail(r.strip().lower(), subject, body, event="REGULAR_DIGEST") for r in req.recipients if "@" in r]
    return {"sent": len(sent), "records": sent}


@app.get("/api/mail/outbox")
async def get_outbox(limit: int = 30) -> dict:
    return {"count": len(mail_service.outbox), "messages": mail_service.outbox[:limit]}

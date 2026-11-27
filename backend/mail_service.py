"""
SKILL-FORGE AI — Event-Driven Email Notification & Digest Service.
Sends real HTML emails via SMTP when SMTP_USER/SMTP_PASS are set,
and records every dispatched email in an inspectable outbox log.
"""
from __future__ import annotations

import os
import smtplib
import time
from email.message import EmailMessage
from typing import Dict, List


class MailService:
    """Handles transactional and digest emails with SMTP + in-memory outbox."""

    def __init__(self, max_outbox: int = 100) -> None:
        self.max_outbox = max_outbox
        self.outbox: List[Dict] = []

    def send_mail(self, to_email: str, subject: str, body: str, event: str = "GENERAL") -> Dict:
        smtp_user = os.environ.get("SMTP_USER", "").strip()
        smtp_pass = os.environ.get("SMTP_PASS", "").strip()
        smtp_host = os.environ.get("SMTP_HOST", "smtp.gmail.com")
        smtp_port = int(os.environ.get("SMTP_PORT", "587"))

        delivery = "outbox_simulated"
        error_msg = None

        if smtp_user and smtp_pass:
            try:
                msg = EmailMessage()
                msg["Subject"] = subject
                msg["From"] = smtp_user
                msg["To"] = to_email
                msg.set_content(body)
                with smtplib.SMTP(smtp_host, smtp_port, timeout=15) as server:
                    server.starttls()
                    server.login(smtp_user, smtp_pass)
                    server.send_message(msg)
                delivery = "smtp_sent"
            except Exception as exc:
                error_msg = str(exc)
                delivery = "smtp_failed_logged"

        record = {
            "id": f"MAIL_{len(self.outbox) + 1:04d}",
            "event": event,
            "to": to_email,
            "subject": subject,
            "body": body,
            "delivery": delivery,
            "error": error_msg,
            "ts": int(time.time()),
        }
        self.outbox.insert(0, record)
        if len(self.outbox) > self.max_outbox:
            self.outbox.pop()
        return record

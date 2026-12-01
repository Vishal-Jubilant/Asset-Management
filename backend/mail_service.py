import base64
import html
import io
import mimetypes
import os
import re
import smtplib
from contextlib import contextmanager
from datetime import datetime
from email import encoders
from email.mime.base import MIMEBase
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import Any, Dict, List, Optional

import pandas as pd
from bs4 import BeautifulSoup
from docx import Document
from dotenv import load_dotenv

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, ".env"))

TEMPLATE_DOCX_PATH = os.path.join(
    BASE_DIR, "Customer Feedback form - final version.docx"
)
ATTACHMENT_FILENAME = "Customer Feedback form - final version.docx"
DEFAULT_SHEET_NAME = "ACPL Customer Base"
EMAIL_REGEX = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
DATE_REGEX = re.compile(r"^\d{2}-\d{2}-\d{4}$")
EXT_TO_ATTACHMENT_MIME = {
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".bmp": "image/bmp",
}
ALLOWED_ATTACHMENT_EXTS = set(EXT_TO_ATTACHMENT_MIME.keys())
ALLOWED_ATTACHMENT_MIMES = set(EXT_TO_ATTACHMENT_MIME.values()) | {"image/jpg"}
MAX_SINGLE_ATTACHMENT_BYTES = 10 * 1024 * 1024
MAX_TOTAL_ATTACHMENTS_BYTES = 15 * 1024 * 1024


class MailConfigError(RuntimeError):
    """Raised when SMTP settings or template files are missing."""


class MailValidationError(ValueError):
    """Raised when the uploaded Excel or email fields are invalid."""


def decode_base64_payload(data: str) -> bytes:
    """Decode raw base64 or data-URI string into file bytes."""
    if not data or not isinstance(data, str):
        raise MailValidationError("Uploaded Excel file data is empty.")
    payload = data.split(",", 1)[1] if "," in data else data
    try:
        return base64.b64decode(payload.strip(), validate=False)
    except Exception as exc:
        raise MailValidationError("Invalid base64 encoding for uploaded Excel file.") from exc


def _normalize_cell_text(value: Any) -> str:
    if value is None or pd.isna(value):
        return ""
    if isinstance(value, (int, float)):
        try:
            if float(value).is_integer():
                return str(int(value))
        except (ValueError, OverflowError):
            pass
    text = str(value).strip()
    if text.lower() in {"nan", "none"}:
        return ""
    if re.fullmatch(r"\d+\.0+", text):
        return text.split(".", 1)[0]
    return text


def _resolve_column(col_map: Dict[str, str], candidates: List[str]) -> Optional[str]:
    for key in candidates:
        if key in col_map:
            return col_map[key]
    return None


def parse_recipients_from_excel(file_bytes: bytes, filename: str) -> List[Dict[str, Any]]:
    """Parse customer rows and email addresses from an uploaded Excel or CSV file."""
    lower_name = (filename or "").lower()
    buffer = io.BytesIO(file_bytes)

    try:
        if lower_name.endswith(".csv"):
            df = pd.read_csv(buffer)
        else:
            engine = "xlrd" if lower_name.endswith(".xls") else "openpyxl"
            excel_file = pd.ExcelFile(buffer, engine=engine)
            sheet_to_read: Any = (
                DEFAULT_SHEET_NAME
                if DEFAULT_SHEET_NAME in excel_file.sheet_names
                else excel_file.sheet_names[0]
            )
            df = pd.read_excel(excel_file, sheet_name=sheet_to_read)
    except Exception as exc:
        raise MailValidationError(f"Could not read Excel file '{filename}': {exc}") from exc

    if df.empty:
        raise MailValidationError("The uploaded Excel file contains no rows.")

    col_map = {str(col).strip().lower(): col for col in df.columns}

    name_col = _resolve_column(col_map, ["customername", "customer name", "name"])
    loan_col = _resolve_column(
        col_map, ["loan number", "loan_number", "loan id", "loan_id", "loan account number"]
    )
    branch_col = _resolve_column(col_map, ["branch", "branch name", "branch_name"])
    mobile_col = _resolve_column(
        col_map, ["mobile number", "mobile_number", "mobile", "phone", "contact"]
    )
    mail_col = _resolve_column(
        col_map, ["customer mail", "customer_mail", "customer email", "email", "mail"]
    )

    if not mail_col:
        raise MailValidationError(
            "Excel must contain a 'Customer Mail' column (alongside CustomerName, Loan Number, Branch, Mobile Number)."
        )

    rows: List[Dict[str, Any]] = []
    for idx, row in df.iterrows():
        raw_mail = _normalize_cell_text(row.get(mail_col))
        if not raw_mail or raw_mail == "0":
            continue

        rows.append(
            {
                "row": int(idx) + 2,  # 1-indexed Excel row accounting for header
                "customerName": _normalize_cell_text(row.get(name_col)) if name_col else "",
                "loanNumber": _normalize_cell_text(row.get(loan_col)) if loan_col else "",
                "branch": _normalize_cell_text(row.get(branch_col)) if branch_col else "",
                "mobileNumber": _normalize_cell_text(row.get(mobile_col)) if mobile_col else "",
                "email": raw_mail.lower(),
            }
        )

    if not rows:
        raise MailValidationError("No rows with a valid 'Customer Mail' value were found in the Excel file.")

    return rows


def _replace_in_paragraph(paragraph: Any, replacements: Dict[str, str]) -> None:
    for run in paragraph.runs:
        for placeholder, value in replacements.items():
            if placeholder in run.text:
                run.text = run.text.replace(placeholder, value)

    # Fallback if Word split a placeholder across multiple runs
    full_text = paragraph.text
    needs_fallback = any(placeholder in full_text for placeholder in replacements)
    if needs_fallback and paragraph.runs:
        updated = full_text
        for placeholder, value in replacements.items():
            updated = updated.replace(placeholder, value)
        paragraph.runs[0].text = updated
        for extra_run in paragraph.runs[1:]:
            extra_run.text = ""


def _process_table(table: Any, replacements: Dict[str, str]) -> None:
    seen_tcs = set()
    for row in table.rows:
        for cell in row.cells:
            tc = cell._tc
            if tc in seen_tcs:
                continue
            seen_tcs.add(tc)
            for paragraph in cell.paragraphs:
                _replace_in_paragraph(paragraph, replacements)
            for nested_table in cell.tables:
                _process_table(nested_table, replacements)


def fill_feedback_docx(template_path: str, replacements: Dict[str, str]) -> bytes:
    """Fill placeholders in the Word feedback template and return DOCX bytes."""
    doc = Document(template_path)

    for paragraph in doc.paragraphs:
        _replace_in_paragraph(paragraph, replacements)

    for table in doc.tables:
        _process_table(table, replacements)

    for section in doc.sections:
        for paragraph in section.header.paragraphs:
            _replace_in_paragraph(paragraph, replacements)
        for table in section.header.tables:
            _process_table(table, replacements)
        for paragraph in section.footer.paragraphs:
            _replace_in_paragraph(paragraph, replacements)
        for table in section.footer.tables:
            _process_table(table, replacements)

    out_buffer = io.BytesIO()
    doc.save(out_buffer)
    return out_buffer.getvalue()


def _sanitize_email_html(raw_html: str) -> str:
    if not raw_html:
        return ""
    soup = BeautifulSoup(raw_html, "html.parser")
    for tag_name in ("script", "style", "iframe", "object", "embed", "link", "meta"):
        for tag in soup.find_all(tag_name):
            tag.decompose()
    for el in soup.find_all(True):
        attrs = dict(el.attrs)
        for attr_name, attr_val in attrs.items():
            lower_attr = attr_name.lower()
            if lower_attr.startswith("on"):
                del el.attrs[attr_name]
            elif lower_attr in {"href", "src"} and isinstance(attr_val, str):
                if attr_val.strip().lower().startswith("javascript:"):
                    del el.attrs[attr_name]
    return str(soup)


def build_html_email_body(description_html: str) -> str:
    """Wrap sanitized editor HTML into a clean email-safe HTML document."""
    body_content = _sanitize_email_html((description_html or "").strip())
    return (
        "<html>"
        "<head><meta charset=\"utf-8\" /></head>"
        '<body style="font-family: Arial, Helvetica, sans-serif; font-size: 14px; line-height: 1.6; color: #1e293b;">'
        f"{body_content}"
        "</body>"
        "</html>"
    )


def _apply_row_placeholders(text: str, replacements: Dict[str, str], escape_html: bool = False) -> str:
    result = text
    for placeholder, value in replacements.items():
        replacement_val = html.escape(value) if escape_html else value
        result = result.replace(placeholder, replacement_val)
    return result


def _load_smtp_config() -> tuple[str, int, str, str]:
    """Load and validate SMTP credentials from backend/.env."""
    load_dotenv(os.path.join(BASE_DIR, ".env"), override=False)
    smtp_host = os.getenv("SMTP_HOST", "smtp.gmail.com").strip()
    smtp_port = int(os.getenv("SMTP_PORT", "587"))
    sender_email = os.getenv("SMTP_SENDER_EMAIL", "").strip()
    sender_password = os.getenv("SMTP_SENDER_PASSWORD", "").strip()

    if not sender_email or not sender_password:
        raise MailConfigError(
            "SMTP credentials are not configured. Set SMTP_SENDER_EMAIL and SMTP_SENDER_PASSWORD in backend/.env."
        )
    return smtp_host, smtp_port, sender_email, sender_password


@contextmanager
def _smtp_session():
    """Yield an authenticated SMTP session and translate SMTP errors consistently."""
    smtp_host, smtp_port, sender_email, sender_password = _load_smtp_config()
    try:
        with smtplib.SMTP(smtp_host, smtp_port, timeout=30) as server:
            server.ehlo()
            server.starttls()
            server.ehlo()
            server.login(sender_email, sender_password)
            yield server, sender_email
    except smtplib.SMTPAuthenticationError as auth_exc:
        raise MailConfigError(
            "SMTP login failed. Verify SMTP_SENDER_EMAIL and App Password in backend/.env."
        ) from auth_exc
    except (smtplib.SMTPException, OSError) as smtp_exc:
        raise MailConfigError(f"SMTP connection error: {smtp_exc}") from smtp_exc


def send_password_reset_otp_email(
    recipient_email: str,
    otp_code: str,
    user_name: str = "",
    expires_minutes: int = 10,
) -> None:
    """Send a 6-digit password reset OTP email using backend/.env SMTP settings."""
    recipient = (recipient_email or "").strip()
    if not EMAIL_REGEX.match(recipient):
        raise MailValidationError(
            "Registered email address is missing or invalid for OTP delivery."
        )

    safe_name = html.escape((user_name or "").strip())
    greeting = f"Hello {safe_name}," if safe_name else "Hello,"
    safe_otp = html.escape(str(otp_code).strip())

    html_body = (
        '<div style="font-family: Arial, Helvetica, sans-serif; color: #1e293b; '
        'line-height: 1.6; max-width: 520px; margin: 0 auto; padding: 24px; '
        'border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">'
        '<h2 style="margin: 0 0 12px 0; color: #0f172a; font-size: 20px;">'
        "Password Reset Verification</h2>"
        f'<p style="margin: 0 0 16px 0; font-size: 14px;">{greeting}</p>'
        '<p style="margin: 0 0 16px 0; font-size: 14px;">'
        "Use the following 6-digit verification code (OTP) to verify your identity "
        "and reset your Ardent Capital password:</p>"
        '<div style="margin: 20px 0; padding: 16px; text-align: center; '
        'background-color: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 10px;">'
        f'<span style="font-family: monospace; font-size: 30px; font-weight: 700; '
        f'letter-spacing: 8px; color: #0f172a;">{safe_otp}</span>'
        "</div>"
        f'<p style="margin: 0 0 12px 0; font-size: 14px; color: #b45309; font-weight: 600;">'
        f"This OTP will expire in {int(expires_minutes)} minutes.</p>"
        '<p style="margin: 0; font-size: 12px; color: #64748b;">'
        "If you did not request a password reset, you can safely ignore this email.</p>"
        "</div>"
    )
    plain_body = (
        f"{greeting}\n\n"
        f"Your Ardent Capital password reset OTP is: {otp_code}\n"
        f"This OTP will expire in {int(expires_minutes)} minutes.\n\n"
        "If you did not request a password reset, please ignore this email."
    )

    with _smtp_session() as (server, sender_email):
        msg = MIMEMultipart("alternative")
        msg["From"] = sender_email
        msg["To"] = recipient
        msg["Subject"] = "Ardent Capital - Password Reset OTP"
        msg.attach(MIMEText(plain_body, "plain", "utf-8"))
        msg.attach(MIMEText(html_body, "html", "utf-8"))
        server.sendmail(sender_email, [recipient], msg.as_string())


def _prepare_extra_attachments(
    extra_attachments: Optional[List[Dict[str, Any]]],
) -> List[Dict[str, Any]]:
    """Validate and resolve MIME types for optional PDF/image attachments."""
    if not extra_attachments:
        return []

    prepared: List[Dict[str, Any]] = []
    total_bytes = 0

    for idx, item in enumerate(extra_attachments, start=1):
        raw_name = str(item.get("filename") or f"attachment-{idx}").strip()
        safe_name = os.path.basename(raw_name).replace("\r", "").replace("\n", "")
        if not safe_name:
            safe_name = f"attachment-{idx}"

        raw_bytes = item.get("bytes")
        if not isinstance(raw_bytes, (bytes, bytearray)) or len(raw_bytes) == 0:
            raise MailValidationError(f"Attachment '{safe_name}' is empty.")

        data_bytes = bytes(raw_bytes)
        if len(data_bytes) > MAX_SINGLE_ATTACHMENT_BYTES:
            raise MailValidationError(
                f"Attachment '{safe_name}' exceeds the 10 MB per-file limit."
            )

        total_bytes += len(data_bytes)
        if total_bytes > MAX_TOTAL_ATTACHMENTS_BYTES:
            raise MailValidationError(
                "Total size of extra attachments exceeds the 15 MB limit."
            )

        ext = os.path.splitext(safe_name)[1].lower()
        declared_type = str(item.get("content_type") or "").split(";", 1)[0].strip().lower()
        guessed_type, _ = mimetypes.guess_type(safe_name)
        guessed_lower = (guessed_type or "").lower()
        ext_mime = EXT_TO_ATTACHMENT_MIME.get(ext, "")

        if ext in ALLOWED_ATTACHMENT_EXTS:
            mime_type = declared_type if declared_type in ALLOWED_ATTACHMENT_MIMES else ext_mime
        elif not ext and declared_type in ALLOWED_ATTACHMENT_MIMES:
            mime_type = declared_type
        elif not ext and guessed_lower in ALLOWED_ATTACHMENT_MIMES:
            mime_type = guessed_lower
        else:
            mime_type = ""

        if mime_type not in ALLOWED_ATTACHMENT_MIMES:
            raise MailValidationError(
                f"Unsupported attachment '{safe_name}'. Only Image and PDF files are allowed."
            )

        maintype, subtype = mime_type.split("/", 1)
        prepared.append(
            {
                "filename": safe_name,
                "maintype": maintype,
                "subtype": subtype,
                "bytes": data_bytes,
            }
        )

    return prepared


def send_bulk_feedback_emails(
    excel_bytes: bytes,
    excel_filename: str,
    subject: str,
    description_html: str,
    send_date: Optional[str] = None,
    extra_attachments: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Generate filled DOCX feedback forms per Excel row and email each recipient."""
    if not os.path.isfile(TEMPLATE_DOCX_PATH):
        raise MailConfigError(
            f"Word template not found at '{TEMPLATE_DOCX_PATH}'."
        )

    _load_smtp_config()
    prepared_attachments = _prepare_extra_attachments(extra_attachments)

    resolved_date = (
        send_date.strip()
        if send_date and DATE_REGEX.match(send_date.strip())
        else datetime.now().strftime("%d-%m-%Y")
    )

    recipients = parse_recipients_from_excel(excel_bytes, excel_filename)
    results: List[Dict[str, Any]] = []
    sent_count = 0
    failed_count = 0
    skipped_count = 0

    valid_rows: List[Dict[str, Any]] = []
    for row in recipients:
        if not EMAIL_REGEX.match(row["email"]):
            skipped_count += 1
            results.append({**row, "sendDate": resolved_date, "status": "skipped", "error": "Invalid email format"})
        else:
            valid_rows.append(row)

    if valid_rows:
        with _smtp_session() as (server, sender_email):
            for row in valid_rows:
                replacements = {
                    "{{CUSTOMER_NAME}}": row["customerName"],
                    "{{LOAN_ID}}": row["loanNumber"],
                    "{{BRANCH}}": row["branch"],
                    "{{DATE}}": resolved_date,
                    "{{MOBILE_NUMBER}}": row["mobileNumber"],
                }
                try:
                    docx_bytes = fill_feedback_docx(TEMPLATE_DOCX_PATH, replacements)
                    row_subject = _apply_row_placeholders(subject.strip(), replacements)
                    row_body_html = build_html_email_body(
                        _apply_row_placeholders(description_html, replacements, escape_html=True)
                    )

                    msg = MIMEMultipart()
                    msg["From"] = sender_email
                    msg["To"] = row["email"]
                    msg["Subject"] = row_subject
                    msg.attach(MIMEText(row_body_html, "html", "utf-8"))

                    part = MIMEBase("application", "octet-stream")
                    part.set_payload(docx_bytes)
                    encoders.encode_base64(part)
                    part.add_header(
                        "Content-Disposition",
                        f'attachment; filename="{ATTACHMENT_FILENAME}"',
                    )
                    msg.attach(part)

                    for extra_att in prepared_attachments:
                        att_part = MIMEBase(extra_att["maintype"], extra_att["subtype"])
                        att_part.set_payload(extra_att["bytes"])
                        encoders.encode_base64(att_part)
                        att_part.add_header(
                            "Content-Disposition",
                            "attachment",
                            filename=extra_att["filename"],
                        )
                        msg.attach(att_part)

                    server.sendmail(sender_email, [row["email"]], msg.as_string())
                    sent_count += 1
                    results.append({**row, "sendDate": resolved_date, "status": "sent"})
                except Exception as row_exc:
                    failed_count += 1
                    results.append(
                        {
                            **row,
                            "sendDate": resolved_date,
                            "status": "failed",
                            "error": str(row_exc),
                        }
                    )

    return {
        "message": f"Processed {len(recipients)} recipient(s): {sent_count} sent, {failed_count} failed, {skipped_count} skipped.",
        "sendDate": resolved_date,
        "totalRows": len(recipients),
        "sentCount": sent_count,
        "failedCount": failed_count,
        "skippedCount": skipped_count,
        "results": results,
    }

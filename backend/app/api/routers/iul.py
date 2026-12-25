"""IUL helpers — analyze PDF title block for autofill."""

from __future__ import annotations

from pathlib import Path
from tempfile import TemporaryDirectory

from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status

from app.api.deps import AuthUser
from app.services.iul_stamp import analyze_stamp_pdf, result_to_dict

router = APIRouter(prefix="/iul", tags=["iul"])

MAX_PDF_BYTES = 150 * 1024 * 1024


@router.post("/analyze-pdf")
async def analyze_iul_pdf(
    current: AuthUser,
    file: UploadFile = File(...),
    extract_signatures: bool = Form(True),
) -> dict:
    """Parse GOST stamp from a drawing PDF. Does not persist the file."""
    _ = current
    name = file.filename or "document.pdf"
    if not name.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Нужен файл PDF",
        )
    # Starlette measures multipart file bytes independently of Content-Length.
    if not file.size:
        raise HTTPException(status_code=400, detail="Пустой файл")
    if file.size > MAX_PDF_BYTES:
        raise HTTPException(status_code=400, detail="PDF слишком большой (макс. 150 МБ)")
    try:
        # Reopen the anonymous spool on Linux. MuPDF can seek through the
        # drawing without allocating a 150 MiB bytes object in the API process.
        if Path("/proc/self/fd").is_dir():
            source = Path("/proc/self/fd") / str(file.file.fileno())
            result = analyze_stamp_pdf(source, name, extract_signatures=extract_signatures)
        else:
            with TemporaryDirectory() as directory:
                source = Path(directory) / "drawing.pdf"
                with source.open("wb") as target:
                    while chunk := await file.read(1024 * 1024):
                        target.write(chunk)
                result = analyze_stamp_pdf(source, name, extract_signatures=extract_signatures)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Не удалось разобрать PDF: {exc}",
        ) from exc
    return result_to_dict(result)

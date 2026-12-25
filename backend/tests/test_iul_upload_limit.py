"""IUL multipart upload boundaries with the real PDF reader."""

import pymupdf

from app.api.routers import iul


def test_iul_multipart_limit(client, monkeypatch):
    assert iul.MAX_PDF_BYTES == 150 * 1024 * 1024
    url = "/api/v1/iul/analyze-pdf"
    login = client.post("/api/v1/auth/login", json={"email": "admin1", "password": "admin1"})
    headers = {"Authorization": "Bearer " + login.json()["access_token"]}
    with pymupdf.open() as doc:
        doc.new_page().insert_text((60, 60), "Sample drawing " * 8)
        pdf = doc.tobytes()
    # Exercise both sides of the byte limit without a 150 MiB CI fixture.
    monkeypatch.setattr(iul, "MAX_PDF_BYTES", len(pdf))
    def send(data):
        return client.post(url, headers=headers, files={"file": ("test.PDF", data, "application/pdf")})
    accepted = send(pdf)
    assert accepted.status_code == 200
    assert not any("открыть PDF" in w for w in accepted.json()["warnings"])
    assert send(pdf + b"\n").status_code == 400
    assert send(b"").status_code == 400
    assert client.post(url, files={"file": ("test.pdf", pdf)}).status_code == 401

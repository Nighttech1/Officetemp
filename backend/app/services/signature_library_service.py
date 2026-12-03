"""Store a versioned library per authenticated organization."""

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.organization import Organization, OrganizationSignatureLibrary
from app.schemas.signature_library import SignatureLibrary


class SignatureLibraryService:
    def __init__(self, db: Session, organization_id: uuid.UUID, *, for_update: bool = False):
        self.db = db
        self.organization_id = organization_id
        if for_update:
            # Serialize even two simultaneous first writes, before a library row exists.
            db.execute(select(Organization.id).where(Organization.id == organization_id).with_for_update()).scalar_one()
        self.row = db.get(OrganizationSignatureLibrary, organization_id)

    def get(self) -> SignatureLibrary:
        if self.row is None:
            return SignatureLibrary()
        return SignatureLibrary(**self.row.library, revision=self.row.revision)

    def replace(self, lib: SignatureLibrary) -> int:
        data = lib.model_dump(exclude={"revision"})
        if self.row is None:
            self.row = OrganizationSignatureLibrary(
                organization_id=self.organization_id, library=data, revision=1,
            )
            self.db.add(self.row)
        else:
            self.row.library = data
            self.row.revision += 1
        self.db.flush()
        return self.row.revision

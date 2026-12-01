
from mwtt import Console
import os
MONGO_KEY = os.getenv("MONGO_KEY")
console = Console("api_common")

def extract_json(request):
    if not hasattr(request, "data"):
        return False, "No data"
    elif not request.is_json:
        return False, "Malformed data"
    else:
        return True, request.get_json()

class BannedOrgs:
    """Org IDs blocked by the BANNED_ORGS env variable (comma-separated)."""

    def __init__(self, org_ids: str | None, contact: str | None) -> None:
        self.org_ids = {
            org_id.strip().lower()
            for org_id in (org_ids or "").split(",")
            if org_id.strip()
        }
        contact = (contact or "").strip() or "the administrator of this application"
        self.message = (
            "This org has been banned because of abuse. "
            f"Please contact {contact} for more information."
        )

    def is_banned(self, org_id: str) -> bool:
        return bool(self.org_ids) and org_id.strip().lower() in self.org_ids

    def response(self):
        return {"error": self.message, "banned": True}, 403


def check_privilege(session, org_id):
    for privilege in session["privileges"]:
            if privilege.get("scope") == "org" and privilege.get("role") == "admin" and org_id == privilege["org_id"]:
                console.debug("user authorized")
                return privilege
    console.warning("user not authorized")
    return None

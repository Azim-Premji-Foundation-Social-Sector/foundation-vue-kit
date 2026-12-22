# Copyright (c) 2026, Azim Premji Foundation and contributors
# For license information, please see license.txt

# One row per record a phone sent from its offline Outbox, keyed by the phone's
# own id for that change, so a retry after a dropped connection returns the
# record already made instead of creating it twice.

from frappe.model.document import Document


class KitOfflineSync(Document):
	pass

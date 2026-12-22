import os

import frappe
from frappe.website.page_renderers.base_renderer import BaseRenderer
from werkzeug.wrappers import Response

# The built service worker lives with the other built files, under
# /assets/foundation_vue_kit/frontend/. A service worker only controls pages at
# or below the address it is served from, and the kit's pages sit at the site
# root (/home, /<doctype>, ...), so the same file is served at /kit-sw.js too.
# It handles only the kit's own pages and files; Desk and /api pass through.
SW_FILENAME = "kit-sw.js"


class ServiceWorkerRenderer(BaseRenderer):
	def can_render(self):
		request = getattr(frappe.local, "request", None)
		return bool(request) and request.path == f"/{SW_FILENAME}"

	def render(self):
		file_path = os.path.join(frappe.get_app_path("foundation_vue_kit", "public", "frontend"), SW_FILENAME)
		# A plain 404 before the first build: Frappe's own 404 page would be
		# remembered for this address and keep answering after the build.
		if not os.path.isfile(file_path):
			return Response("", status=404)

		# A fixed file name, never one taken from the request.
		with open(file_path, "rb") as f:  # nosemgrep: frappe-security-file-traversal
			data = f.read()

		response = Response(data, mimetype="application/javascript")
		response.headers["Service-Worker-Allowed"] = "/"
		# A new build must reach phones at their next check, not after a day.
		response.headers["Cache-Control"] = "no-cache"
		return response

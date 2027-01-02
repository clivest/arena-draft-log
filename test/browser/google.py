"""A stand-in for Google's sign-in page and Drive, holding one file."""

import json
import re
from urllib.parse import parse_qsl, urlencode, urlparse

SCOPE = "https://www.googleapis.com/auth/drive.file"
CORS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "*",
    "Access-Control-Allow-Methods": "*",
}


class FakeGoogle:
    def __init__(self):
        self.token = "token-1"
        self.file = None
        self.file_details = None
        self.writes = 0
        self.sign_ins = []
        self.is_down = False
        self.reply = self.grant

    def answer(self, route):
        """Handles a request if it is for Google."""
        url = route.request.url
        if url.startswith("https://accounts.google.com/o/oauth2/"):
            self.sign_in(route)
        elif url.startswith("https://www.googleapis.com/") and not self.is_down:
            self.call(route)
        else:
            return False
        return True

    def results(self):
        """The wins and losses of each draft in the file, by set."""
        drafts = json.loads(self.file)["drafts"]
        return {draft["set"]: (draft["wins"], draft["losses"]) for draft in drafts}

    # What the sign-in page can send back.

    def grant(self, state):
        return {
            "access_token": self.token,
            "expires_in": "3599",
            "token_type": "Bearer",
            "state": state,
            "scope": SCOPE,
        }

    def deny(self, state):
        return {"error": "access_denied", "state": state}

    def grant_without_drive(self, state):
        return self.grant(state) | {"scope": "openid"}

    def grant_someone_else(self, _state):
        return self.grant("not-the-state-that-was-sent")

    def sign_in(self, route):
        query = dict(parse_qsl(urlparse(route.request.url).query))
        self.sign_ins.append(query)
        address = f"{query['redirect_uri']}#{urlencode(self.reply(query['state']))}"
        script = f"<script>location.replace({json.dumps(address)})</script>"
        route.fulfill(content_type="text/html", body=script)

    def call(self, route):
        request = route.request
        path = urlparse(request.url).path
        if request.method == "OPTIONS":
            route.fulfill(status=204, headers=CORS)
        elif request.headers.get("authorization") != f"Bearer {self.token}":
            route.fulfill(status=401, json={}, headers=CORS)
        elif path.endswith("/about"):
            route.fulfill(json={"user": {"emailAddress": "me@example.com"}}, headers=CORS)
        elif request.method != "GET":
            self.write(request)
            route.fulfill(json={"id": "file-1"}, headers=CORS)
        elif path.endswith("/files"):
            files = [] if self.file is None else [{"id": "file-1"}]
            route.fulfill(json={"files": files}, headers=CORS)
        else:
            route.fulfill(body=self.file, content_type="application/json", headers=CORS)

    def write(self, request):
        self.writes += 1
        if request.method == "POST":
            boundary = re.search("boundary=(.+)", request.headers["content-type"]).group(1)
            _, details, content, _ = request.post_data.split(f"--{boundary}")
            self.file_details = json.loads(details.split("\r\n\r\n", 1)[1])
            self.file = content.split("\r\n\r\n", 1)[1].strip()
        else:
            self.file = request.post_data
        json.loads(self.file)

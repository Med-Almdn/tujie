"""One TLS context for every HTTP client the agent makes.

A new `httpx.AsyncClient` builds its own context, and loading the certificate store took up to
15 s on Windows, on the event loop: the whole agent stopped answering while a lesson's boards
were being asked for (measured with a stack sampler). Built once, at start, it costs nothing after.
"""

from __future__ import annotations

import ssl
from functools import cache

import certifi


@cache
def tls() -> ssl.SSLContext:
    return ssl.create_default_context(cafile=certifi.where())

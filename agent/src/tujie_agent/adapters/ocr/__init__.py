"""OCR adapters: PaddleOCR (real, optional extra) and scripted fakes for tests."""

from tujie_agent.adapters.ocr.fake import FakeLayoutDetector, FakeOcrEngine
from tujie_agent.adapters.ocr.paddle import PaddleLayoutDetector, PaddleOcrEngine, ocr_available

__all__ = [
    "FakeLayoutDetector",
    "FakeOcrEngine",
    "PaddleLayoutDetector",
    "PaddleOcrEngine",
    "ocr_available",
]

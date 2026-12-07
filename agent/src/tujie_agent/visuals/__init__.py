"""Visual types known to the agent: body model, prompt file, accepted region kinds, validation.

Adding a visual type (ARCHITECTURE.md section 10.5): contracts/visuals/<type>.json → codegen →
visuals/<type>.py → register below → prompts/visuals/<type>.v1.md → renderer in the app.
"""

from __future__ import annotations

from tujie_agent.pipeline.plugins import VisualType
from tujie_agent.registry import Registry
from tujie_agent.visuals.flow import FlowVisual
from tujie_agent.visuals.text_card import TextCardVisual


def build_visual_registry() -> Registry[str, VisualType]:
    registry: Registry[str, VisualType] = Registry("visuals")
    for visual in (FlowVisual(), TextCardVisual()):
        registry.register(visual.name, visual)
    return registry


__all__ = ["build_visual_registry"]

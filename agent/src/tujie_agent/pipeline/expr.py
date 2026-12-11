"""A function of x, as a board's plot writes it: parsed safely (no eval), so a curve the app
cannot draw is dropped before it reaches the board. The app reads the same grammar
(app/src/shared/expr.ts).

    expr   := term (("+" | "-") term)*
    term   := unary (("*" | "/") unary | unary)*      2x, 3(x+1), x sin(x): implicit times
    unary  := ("-" | "+") unary | power
    power  := atom ("^" unary)?                       -x^2 is -(x^2); 2^-x works
    atom   := number | x | pi | e | name "(" expr ")" | "(" expr ")" | "|" expr "|"
"""

from __future__ import annotations

import math
import operator
import re
from collections.abc import Callable

Fn = Callable[[float], float]

FUNCTIONS: dict[str, Fn] = {
    "sin": math.sin,
    "cos": math.cos,
    "tan": math.tan,
    "exp": math.exp,
    "ln": math.log,
    "log": math.log10,
    "sqrt": math.sqrt,
    "abs": abs,
}
CONSTANTS = {"pi": math.pi, "e": math.e}
TOKEN = re.compile(r"\s*(?:(\d+\.?\d*|\.\d+)|([A-Za-z]+)|(\*\*|[-+*/^()|]))")
MAX_LENGTH = 80


def _tokens(text: str) -> list[str]:
    tokens: list[str] = []
    at = 0
    text = text.strip()
    while at < len(text):
        match = TOKEN.match(text, at)
        if match is None:
            raise ValueError(f"cannot read {text[at:]!r}")
        token = match.group(1) or match.group(2) or match.group(3)
        tokens.append("^" if token == "**" else token)
        at = match.end()
    return tokens


OPS: dict[str, Callable[[float, float], float]] = {
    "+": operator.add,
    "-": operator.sub,
    "*": operator.mul,
    "/": operator.truediv,
}


def _combine(op: Callable[[float, float], float], a: Fn, b: Fn) -> Fn:
    return lambda x: op(a(x), b(x))


class _Parser:
    def __init__(self, tokens: list[str]) -> None:
        self.tokens = tokens
        self.at = 0

    def peek(self) -> str | None:
        return self.tokens[self.at] if self.at < len(self.tokens) else None

    def take(self, expected: str | None = None) -> str:
        token = self.peek()
        if token is None or (expected is not None and token != expected):
            raise ValueError(f"expected {expected or 'more'}, got {token}")
        self.at += 1
        return token

    def expr(self) -> Fn:
        left = self.term()
        while self.peek() in ("+", "-"):
            op = self.take()
            left = _combine(OPS[op], left, self.term())
        return left

    def term(self) -> Fn:
        left = self.unary()
        while True:
            token = self.peek()
            if token in ("*", "/"):
                self.take()
                left = _combine(OPS[token], left, self.unary())
            elif token is not None and (token == "(" or token[0].isalnum() or token[0] == "."):
                left = _combine(operator.mul, left, self.unary())  # implicit times: 2x, 3(x+1)
            else:
                return left

    def unary(self) -> Fn:
        if self.peek() == "-":
            self.take()
            inner = self.unary()
            return lambda x: -inner(x)
        if self.peek() == "+":
            self.take()
            return self.unary()
        return self.power()

    def power(self) -> Fn:
        base = self.atom()
        if self.peek() == "^":
            self.take()
            exponent = self.unary()
            return lambda x: base(x) ** exponent(x)
        return base

    def atom(self) -> Fn:
        token = self.take()
        if token[0].isdigit() or token[0] == ".":
            value = float(token)
            return lambda x: value
        if token == "x":
            return lambda x: x
        if token in CONSTANTS:
            value = CONSTANTS[token]
            return lambda x: value
        if token in FUNCTIONS:
            fn = FUNCTIONS[token]
            self.take("(")
            inner = self.expr()
            self.take(")")
            return lambda x: fn(inner(x))
        if token == "(":
            inner = self.expr()
            self.take(")")
            return inner
        if token == "|":
            inner = self.expr()
            self.take("|")
            return lambda x: abs(inner(x))
        raise ValueError(f"unknown name {token!r}")


def parse(text: str) -> Fn:
    """`text` as a function of x; ValueError if it is not one."""
    if not text or len(text) > MAX_LENGTH:
        raise ValueError("empty or too long")
    parser = _Parser(_tokens(text))
    fn = parser.expr()
    if parser.peek() is not None:
        raise ValueError(f"unexpected {parser.peek()}")
    return fn


def sample(fn: Fn, x: float) -> float | None:
    """fn(x), or None where it is undefined (log of a negative, division by zero, ...)."""
    try:
        y = fn(x)
    except (ValueError, ZeroDivisionError, OverflowError):
        return None
    if isinstance(y, complex) or not math.isfinite(y):
        return None
    return y

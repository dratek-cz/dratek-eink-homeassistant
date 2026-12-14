"""Widget interpreter (Python half). One declarative spec -> SVG, identical to widgets/engine.js.

A widget is data (frontend/widgets/<id>.json): slots (entity bindings), props (form fields) and a
`draw` tree of a handful of primitives (rect, text, para, bignum, line, circle, arc, poly, icon,
group, cols, rows, let, if, for) whose attributes are tiny expressions. The browser draws a widget
with engine.js, the automatic refresh with this file; both produce the very same SVG string, which
tests/test_widget_engine.py proves by running both over every widget, size and palette.

Rules that keep the two ports identical (see design-proposal/widgety/ARCHITEKTURA.md):
  * numbers print through `fmt` (3 decimals, trailing zeros removed) and round half up (`r0`),
  * text widths come from svg_text.svg_text_width (a fixed per-glyph table, no font access),
  * division by zero is 0, arithmetic coerces null to 0, comparisons are numeric,
  * `&&`, `||`, `!` and comparisons return real booleans, never one of their operands.
Never raises out of `render_widget`: a broken spec or input renders the "widget error" fallback.
"""

from __future__ import annotations

import json
import logging
import math
import re
from pathlib import Path
from typing import Any

from . import widget_data
from .qr_code import make_matrix
from .widget_shapes import box_runs, region_runs, sector_runs, trace_runs
from .svg_kit import CAP, GOOD_SIZES, INK, MIN_TEXT, fmt, r0
from .svg_text import escape_xml
from .svg_text import svg_text_width as _table_width

_LOGGER = logging.getLogger(__name__)

FONT = "Arimo, Arial, Helvetica, sans-serif"
MAX_STEPS = 6000
MAX_LOOP = 120
MAX_SIDE = 2400
COLOR_NAMES = ("auto", "black", "white", "red", "yellow", "green", "blue", "orange")
OFF_STATES = {"", "0", "off", "false", "no", "closed", "unavailable", "unknown", "none", "null"}
MAX_PIXELS = 12_000_000
ON_STATES = {"on", "true", "open", "home", "unlocked", "active", "playing", "heat", "heating", "detected", "yes", "1", "opening", "armed_home", "armed_away", "triggered"}
UNAVAILABLE = {"unavailable", "unknown", "none", ""}
WD_CS = ("Po", "Út", "St", "Čt", "Pá", "So", "Ne")
WD_CS_LONG = ("Pondělí", "Úterý", "Středa", "Čtvrtek", "Pátek", "Sobota", "Neděle")
WD_EN = ("Mo", "Tu", "We", "Th", "Fr", "Sa", "Su")
WD_EN_LONG = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
MON_CS = ("led", "úno", "bře", "dub", "kvě", "čvn", "čvc", "srp", "zář", "říj", "lis", "pro")
MON_CS_LONG = ("ledna", "února", "března", "dubna", "května", "června", "července", "srpna", "září", "října", "listopadu", "prosince")
MON_EN = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
MON_EN_LONG = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")

_ICON_FILE = Path(__file__).parent / "frontend" / "widgets" / "icons.json"
_ICONS: dict[str, str] | None = None


class WidgetError(Exception):
    """A spec or expression the interpreter cannot evaluate."""


def icons() -> dict[str, str]:
    global _ICONS
    if _ICONS is None:
        try:
            _ICONS = json.loads(_ICON_FILE.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            _ICONS = {}
    return _ICONS


def svg_text_width(text: str, size: float, bold: bool) -> float:
    """The shared per-glyph table, with the ellipsis and the en dash at their real width (as engine.js)."""
    if "…" not in text and "–" not in text:
        return _table_width(text, size, bold)
    ems = 0.0
    for char in text:  # one glyph after another, so the sum matches JavaScript to the last bit
        ems += 1.0 if char == "…" else 0.56 if char == "–" else _table_width(char, 1, bold)
    return ems * size


# ------------------------------------------------------------------ expressions
_TOKEN = re.compile(r"\s*(?:(\d+(?:\.\d+)?)|('(?:[^'\\]|\\.)*')|([A-Za-z_][A-Za-z0-9_]*)|(&&|\|\||==|!=|<=|>=|[-+*/%<>!?:,()\[\]]))")
_BINARY = {"||": 1, "&&": 2, "==": 3, "!=": 3, "<": 4, ">": 4, "<=": 4, ">=": 4, "+": 5, "-": 5, "*": 6, "/": 6, "%": 6}
_NUMBER = re.compile(r"^\s*-?\d+(?:\.\d+)?\s*$")
_AST: dict[str, Any] = {}
_DURATION = re.compile(r"^\s*(\d+):(\d{2}):(\d{2})")
_LITERALS = {"true": True, "false": False, "null": None}
_DATE = re.compile(r"^\s*(\d{4})-(\d{1,2})-(\d{1,2})")


def _tokens(source: str) -> list[tuple[str, Any]]:
    out: list[tuple[str, Any]] = []
    pos = 0
    text = source.rstrip()
    while pos < len(text):
        match = _TOKEN.match(text, pos)
        if not match:
            raise WidgetError(f"bad token in expression: {source!r}")
        number, string, ident, op = match.groups()
        if number is not None:
            out.append(("num", float(number)))
        elif string is not None:
            out.append(("str", re.sub(r"\\(.)", r"\1", string[1:-1])))
        elif ident is not None:
            out.append(("id", ident))
        else:
            out.append(("op", op))
        pos = match.end()
    return out


class _Parser:
    def __init__(self, source: str) -> None:
        self.source = source
        self.tokens = _tokens(source)
        self.pos = 0

    def peek(self) -> tuple[str, Any] | None:
        return self.tokens[self.pos] if self.pos < len(self.tokens) else None

    def take(self) -> tuple[str, Any]:
        token = self.peek()
        if token is None:
            raise WidgetError(f"unexpected end of expression: {self.source!r}")
        self.pos += 1
        return token

    def expect(self, value: str) -> None:
        token = self.take()
        if token != ("op", value):
            raise WidgetError(f"expected {value!r} in {self.source!r}")

    def parse(self) -> Any:
        node = self.ternary()
        if self.peek() is not None:
            raise WidgetError(f"trailing input in expression: {self.source!r}")
        return node

    def ternary(self) -> Any:
        cond = self.binary(1)
        if self.peek() == ("op", "?"):
            self.take()
            yes = self.ternary()
            self.expect(":")
            no = self.ternary()
            return ("?", cond, yes, no)
        return cond

    def binary(self, level: int) -> Any:
        left = self.unary()
        while True:
            token = self.peek()
            if token is None or token[0] != "op" or _BINARY.get(token[1], 0) < level:
                return left
            op = token[1]
            self.take()
            right = self.binary(_BINARY[op] + 1)
            left = ("b", op, left, right)

    def unary(self) -> Any:
        token = self.peek()
        if token in (("op", "-"), ("op", "!")):
            self.take()
            return ("u", token[1], self.unary())
        return self.primary()

    def primary(self) -> Any:
        kind, value = self.take()
        if kind == "num" or kind == "str":
            return ("lit", value)
        if kind == "id":
            if self.peek() == ("op", "("):
                self.take()
                args = []
                if self.peek() != ("op", ")"):
                    args.append(self.ternary())
                    while self.peek() == ("op", ","):
                        self.take()
                        args.append(self.ternary())
                self.expect(")")
                return ("call", value, args)
            if value in _LITERALS:
                return ("lit", _LITERALS[value])
            return ("var", value)
        if (kind, value) == ("op", "("):
            node = self.ternary()
            self.expect(")")
            return node
        if (kind, value) == ("op", "["):
            items = []
            if self.peek() != ("op", "]"):
                items.append(self.ternary())
                while self.peek() == ("op", ","):
                    self.take()
                    items.append(self.ternary())
            self.expect("]")
            return ("arr", items)
        raise WidgetError(f"unexpected {value!r} in {self.source!r}")


def parse_expression(source: str) -> Any:
    ast = _AST.get(source)
    if ast is None:
        if len(_AST) > 4000:
            _AST.clear()
        ast = _AST[source] = _Parser(source).parse()
    return ast


def truthy(value: Any) -> bool:
    if value is None or value is False:
        return False
    if isinstance(value, bool):
        return True
    if isinstance(value, (int, float)):
        return value == value and value != 0
    if isinstance(value, (str, list)):
        return len(value) > 0
    return True


def tonum(value: Any) -> float:
    if isinstance(value, bool):
        return 1.0 if value else 0.0
    if isinstance(value, (int, float)):
        return float(value) if value == value else 0.0
    if isinstance(value, str) and _NUMBER.match(value):
        return float(value)
    return 0.0


def tostr(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        if value != value or value in (math.inf, -math.inf):
            return ""
        if value == math.floor(value) and abs(value) < 1e15:
            return str(int(value))
        return fmt(value)
    if isinstance(value, list):
        return ",".join(tostr(item) for item in value)
    return str(value)


def _kind(value: Any) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "bool"
    if isinstance(value, (int, float)):
        return "num"
    if isinstance(value, str):
        return "str"
    return "arr"


def equals(a: Any, b: Any) -> bool:
    ka, kb = _kind(a), _kind(b)
    if ka != kb:
        return False
    if ka in ("null",):
        return True
    if ka == "arr":
        return a is b
    return a == b


def nf(value: Any, decimals: Any = None, lang: str = "cs") -> str:
    """Locale number: half-up rounding, decimal comma (cs), NBSP grouping from 10 000, `auto` drops ",0"."""
    if value is None or isinstance(value, bool) or not isinstance(value, (int, float)) or value != value:
        return "–"
    auto = decimals is None or decimals == "" or decimals == "auto"
    places = (1 if abs(value) < 100 else 0) if auto else max(0, min(4, int(tonum(decimals))))
    scale = 10 ** places
    count = int(math.floor(abs(value) * scale + 0.5))
    whole, frac = divmod(count, scale)
    digits = str(whole)
    if len(digits) > 4:
        groups = []
        while digits:
            groups.insert(0, digits[-3:])
            digits = digits[:-3]
        digits = " ".join(groups)
    text = digits
    if places:
        frac_text = str(frac).rjust(places, "0")
        if auto:
            frac_text = frac_text.rstrip("0")
        if frac_text:
            text += ("," if lang != "en" else ".") + frac_text
    return ("-" + text) if value < 0 and count > 0 else text


def _snap_down(size: float, minimum: float = MIN_TEXT) -> int:
    """Largest "good" font size <= size (never below minimum)."""
    best = None
    for candidate in GOOD_SIZES:
        if candidate <= size + 0.01:
            best = candidate
        else:
            break
    if best is None:
        best = GOOD_SIZES[0]
    return int(max(minimum, best))


def fs(value: Any) -> int:
    """Nearest good size (like kit.fs without the display scale)."""
    size = tonum(value)
    best, distance = GOOD_SIZES[0], math.inf
    for candidate in GOOD_SIZES:
        gap = abs(candidate - size)
        if gap < distance:
            best, distance = candidate, gap
    return max(MIN_TEXT, best)


def fit_size(text: Any, max_w: Any, size: Any, minimum: Any = MIN_TEXT, bold: Any = True) -> int:
    """Largest good size <= size whose text width fits max_w (not below minimum)."""
    text = tostr(text)
    want = max(tonum(minimum), tonum(size))
    top = _snap_down(want, tonum(minimum))
    limit = tonum(max_w)
    if not limit or not text:
        return top
    index = 0
    for position, candidate in enumerate(GOOD_SIZES):
        if candidate <= top:
            index = position
    guard = 0
    while guard < 600 and index > 0 and GOOD_SIZES[index] > tonum(minimum) and svg_text_width(text, GOOD_SIZES[index], truthy(bold)) > limit:
        index -= 1
        guard += 1
    return int(max(tonum(minimum), min(top, GOOD_SIZES[index])))


def trunc_text(text: Any, max_w: Any, size: Any, bold: Any = True) -> str:
    shown = tostr(text)
    limit = tonum(max_w)
    if not limit or svg_text_width(shown, tonum(size), truthy(bold)) <= limit + 0.5:
        return shown
    while len(shown) > 1 and svg_text_width(shown + "…", tonum(size), truthy(bold)) > limit:
        shown = shown[:-1]
    return shown.rstrip() + "…"


def wrap_text(text: Any, max_w: Any, size: Any, bold: Any = True, max_lines: Any = 0) -> list[str]:
    """Greedy word wrap; when text remains after the last allowed line it ends with an ellipsis."""
    limit, px, strong = tonum(max_w), tonum(size), truthy(bold)
    cap = int(tonum(max_lines)) or 99
    words = [w for w in tostr(text).replace("\n", " ").split(" ") if w != ""]
    lines: list[str] = []
    current = ""
    index = 0
    truncated = False
    while index < len(words):
        word = words[index]
        trial = word if not current else current + " " + word
        if svg_text_width(trial, px, strong) <= limit:
            current = trial
            index += 1
            continue
        if current:
            lines.append(current)
            current = ""
            if len(lines) >= cap:
                truncated = True
                break
            continue
        cut = word  # a single word wider than the line: cut it
        while len(cut) > 1 and svg_text_width(cut, px, strong) > limit:
            cut = cut[:-1]
        lines.append(cut)
        rest = word[len(cut):]
        if rest:
            words[index] = rest
        else:
            index += 1
        if len(lines) >= cap:
            truncated = index < len(words)
            break
    if current and len(lines) < cap:
        lines.append(current)
    if truncated and lines:
        last = lines[-1]
        while len(last) > 1 and svg_text_width(last + "…", px, strong) > limit:
            last = last[:-1]
        lines[-1] = last.rstrip() + "…"
    return lines[:cap]


def status_of(value: Any, warn: Any, bad: Any, direction: Any = "hi") -> str:
    if value is None or isinstance(value, bool) or not isinstance(value, (int, float)) or value != value:
        return "none"
    v = float(value)
    if tostr(direction) == "lo":
        return "bad" if v <= tonum(bad) else "warn" if v <= tonum(warn) else "ok"
    return "bad" if v >= tonum(bad) else "warn" if v >= tonum(warn) else "ok"


def spark_points(series: Any, x: Any, y: Any, w: Any, h: Any, lo: Any = None, hi: Any = None) -> list[float]:
    values = [float(v) for v in series if isinstance(v, (int, float)) and not isinstance(v, bool) and v == v] if isinstance(series, list) else []
    if not values:
        return []
    low = min(values) if lo is None else tonum(lo)
    high = max(values) if hi is None else tonum(hi)
    if high - low < 1e-9:
        low, high = low - 1, high + 1
    count = len(values)
    out: list[float] = []
    for index, value in enumerate(values):
        px = tonum(x) + (tonum(w) * index / (count - 1) if count > 1 else tonum(w) / 2)
        py = tonum(y) + tonum(h) - (min(high, max(low, value)) - low) / (high - low) * tonum(h)
        out.extend([r0(px * 100) / 100, r0(py * 100) / 100])
    return out


def _lst(value: Any) -> list[Any]:
    return value if isinstance(value, list) else []


def _num_list(value: Any) -> list[float]:
    return [float(v) for v in _lst(value) if isinstance(v, (int, float)) and not isinstance(v, bool) and v == v]


def _names(scope: dict[str, Any], short: tuple[str, ...], long: tuple[str, ...], en_short: tuple[str, ...], en_long: tuple[str, ...], index: Any, full: Any) -> str:
    table = (en_long if truthy(full) else en_short) if scope.get("lang") == "en" else (long if truthy(full) else short)
    return table[int(tonum(index)) % len(table)]


def ago_text(seconds: Any, lang: str = "cs") -> str:
    if seconds is None:
        return "–"
    s = max(0, tonum(seconds))
    en = lang == "en"
    if s < 60:
        return "now" if en else "teď"
    if s < 3600:
        return f"{int(s // 60)} min"
    if s < 86400:
        return f"{int(s // 3600)} h"
    return f"{int(s // 86400)} d"


def _fn_color(scope: dict[str, Any], kind: str, status: Any) -> str:
    table = scope["_tones"] if kind == "fill" else scope["_tonest"]
    return table.get(tostr(status), table["none"])


def call_function(name: str, args: list[Any], scope: dict[str, Any]) -> Any:
    a = args
    n = len(a)
    if name == "min":
        return min(tonum(v) for v in a) if a else 0.0
    if name == "max":
        return max(tonum(v) for v in a) if a else 0.0
    if name == "abs":
        return abs(tonum(a[0]))
    if name == "round":
        return float(r0(tonum(a[0])))
    if name == "floor":
        return float(math.floor(tonum(a[0])))
    if name == "ceil":
        return float(math.ceil(tonum(a[0])))
    if name == "clamp":
        return max(tonum(a[1]), min(tonum(a[2]), tonum(a[0])))
    if name == "sqrt":
        return math.sqrt(max(0.0, tonum(a[0])))
    if name == "pct":
        lo, hi = tonum(a[1]), tonum(a[2])
        return 0.0 if hi == lo or a[0] is None else max(0.0, min(1.0, (tonum(a[0]) - lo) / (hi - lo)))
    if name == "lerp":
        return tonum(a[0]) + (tonum(a[1]) - tonum(a[0])) * tonum(a[2])
    if name == "num":
        return tonum(a[0]) if isinstance(a[0], (int, float, str)) and not isinstance(a[0], bool) else None
    if name == "str":
        return tostr(a[0])
    if name == "isnull":
        return a[0] is None
    if name == "coalesce":
        for value in a:
            if value is not None and value != "":
                return value
        return None
    if name == "len":
        return float(len(a[0])) if isinstance(a[0], (list, str)) else 0.0
    if name == "at":
        items = a[0]
        if isinstance(items, list):
            i = int(tonum(a[1]))
            return items[i] if 0 <= i < len(items) else None
        return None
    if name == "sum":
        return _add_all(_num_list(a[0]))
    if name == "amin":
        values = _num_list(a[0])
        return min(values) if values else None
    if name == "amax":
        values = _num_list(a[0])
        return max(values) if values else None
    if name == "last":
        items = _lst(a[0])
        return items[-1] if items else None
    if name == "upper":
        return tostr(a[0]).upper()
    if name == "lower":
        return tostr(a[0]).lower()
    if name == "cat":
        return "".join(tostr(v) for v in a)
    if name == "tw":
        return svg_text_width(tostr(a[0]), tonum(a[1]), truthy(a[2]) if n > 2 else True)
    if name == "fit":
        return float(fit_size(a[0], a[1], a[2], a[3] if n > 3 else MIN_TEXT, a[4] if n > 4 else True))
    if name == "fs":
        return float(fs(a[0]))
    if name == "cap":
        return float(r0(tonum(a[0]) * CAP))
    if name == "trunc":
        return trunc_text(a[0], a[1], a[2], a[3] if n > 3 else True)
    if name == "wrap":
        return wrap_text(a[0], a[1], a[2], a[3] if n > 3 else True, a[4] if n > 4 else 0)
    if name == "nf":
        return nf(a[0], a[1] if n > 1 else None, scope.get("lang", "cs"))
    if name == "two":
        return str(int(tonum(a[0]))).rjust(2, "0")
    if name == "wd":
        return _names(scope, WD_CS, WD_CS_LONG, WD_EN, WD_EN_LONG, a[0], a[1] if n > 1 else False)
    if name == "mon":
        return _names(scope, MON_CS, MON_CS_LONG, MON_EN, MON_EN_LONG, tonum(a[0]) - 1, a[1] if n > 1 else False)
    if name == "ago":
        return ago_text(a[0], scope.get("lang", "cs"))
    if name == "status":
        return status_of(a[0], a[1], a[2], a[3] if n > 3 else "hi")
    if name == "tone":
        return _fn_color(scope, "fill", a[0])
    if name == "tonet":
        return _fn_color(scope, "text", a[0])
    if name == "onc":
        fill = tostr(a[0])
        return INK["black"] if fill in (INK["yellow"], INK["white"]) else scope["ink"] if fill == scope["bg"] else INK["white"]
    if name == "spark":
        return spark_points(a[0], a[1], a[2], a[3], a[4], a[5] if n > 5 else None, a[6] if n > 6 else None)
    if name == "rep":
        return tostr(a[0]).replace(tostr(a[1]), tostr(a[2]))
    if name == "isomin":
        fields = widget_data.local_fields(tostr(a[0]), int(tonum(scope.get("now_off"))))
        return float(fields["n"]) if fields else None
    if name == "dmin":
        match = _DURATION.match(tostr(a[0]))
        return int(match.group(1)) * 60 + int(match.group(2)) + int(match.group(3)) / 60 if match else None
    if name == "get":
        return a[0].get(tostr(a[1])) if isinstance(a[0], dict) else None
    if name == "qrn":
        matrix = make_matrix(tostr(a[0]), tostr(a[1]) if n > 1 else "M")
        return float(len(matrix)) if matrix else 0.0
    if name == "concat":
        out: list[Any] = []
        for value in a:
            out.extend(value if isinstance(value, list) else [value])
        return out
    if name == "lookup":
        key = tostr(a[0])
        for pair in tostr(a[1]).split(";"):
            head, sep, tail = pair.partition("=")
            if sep and head == key:
                return tail
        return a[2] if n > 2 else None
    if name == "dpart":
        match = _DATE.match(tostr(a[0]))
        return float(int(match.group(int(tonum(a[1]) % 3) + 1))) if match else 0.0
    if name == "jd":
        year, month, day = int(tonum(a[0])), int(tonum(a[1])), int(tonum(a[2]))
        year2 = year - 1 if month <= 2 else year
        era = year2 // 400
        yoe = year2 - era * 400
        doy = (153 * ((month + 9) % 12) + 2) // 5 + day - 1
        return float(era * 146097 + yoe * 365 + yoe // 4 - yoe // 100 + doy)
    if name == "shade":
        return _shade_fill(scope["_out"], tostr(a[0]), tostr(a[1]) if n > 1 else scope["fg"], None if n > 2 and a[2] == "none" else (tostr(a[2]) if n > 2 else None))
    if name == "sind":
        return _round9(math.sin(tonum(a[0]) * (math.pi / 180)))
    if name == "cosd":
        return _round9(math.cos(tonum(a[0]) * (math.pi / 180)))
    if name == "tx":  # the element's own text (props.tx_<key>), else the default
        own = (scope.get("_props") or {}).get(f"tx_{tostr(a[0])}")
        return own if isinstance(own, str) and own != "" else a[1]
    if name == "ink":
        return ink_of(a[0], a[1] if n > 1 else scope["fg"], scope)
    if name == "serie":
        return serie_of(a[0], scope)
    if name == "resample":
        return resample_list(a[0], a[1], a[2] if n > 2 else "mean")
    if name == "slice":
        if not isinstance(a[0], list):
            return []
        start = max(0, int(tonum(a[1])))
        return a[0][start:start + max(0, int(tonum(a[2])))] if n > 2 else a[0][start:]
    if name == "nice":
        return nice_scale(a[0], a[1], a[2] if n > 2 else 4)
    if name == "hist":
        return histogram(a[0], a[1], a[2], a[3])
    if name == "valid":
        return [v for v in _num_list(a[0]) if v > -1e11]
    if name == "amean":
        values = _num_list(a[0])
        return _add_all(values) / len(values) if values else None
    if name == "zipsum":
        x, y = _num_list(a[0]), _num_list(a[1])
        total = max(len(x), len(y))
        pad_x, pad_y = [0.0] * (total - len(x)) + x, [0.0] * (total - len(y)) + y
        return [max(0.0, p) + max(0.0, q) for p, q in zip(pad_x, pad_y)]
    if name == "indexof":
        if not isinstance(a[0], list):
            return -1.0
        for i, v in enumerate(a[0]):
            if equals(v, a[1]):
                return float(i)
        return -1.0
    if name == "stair":
        v = _num_list(a[0])
        out = v[:2]
        for i in range(2, len(v) - 1, 2):
            out.extend([v[i], v[i - 1], v[i], v[i + 1]])
        return out
    if name == "range":
        return [float(i) for i in range(int(max(0, min(MAX_LOOP, tonum(a[0])))))]
    raise WidgetError(f"unknown function {name}")


def evaluate(node: Any, scope: dict[str, Any]) -> Any:
    kind = node[0]
    if kind == "lit":
        return node[1]
    if kind == "var":
        return scope.get(node[1])
    if kind == "u":
        value = evaluate(node[2], scope)
        return (not truthy(value)) if node[1] == "!" else -tonum(value)
    if kind == "b":
        op = node[1]
        if op == "&&":
            return truthy(evaluate(node[2], scope)) and truthy(evaluate(node[3], scope))
        if op == "||":
            return truthy(evaluate(node[2], scope)) or truthy(evaluate(node[3], scope))
        left, right = evaluate(node[2], scope), evaluate(node[3], scope)
        if op == "==":
            return equals(left, right)
        if op == "!=":
            return not equals(left, right)
        if op == "+":
            if isinstance(left, str) or isinstance(right, str):
                return tostr(left) + tostr(right)
            return tonum(left) + tonum(right)
        x, y = tonum(left), tonum(right)
        if op == "-":
            return x - y
        if op == "*":
            return x * y
        if op == "/":
            return x / y if y != 0 else 0.0
        if op == "%":
            return math.fmod(x, y) if y != 0 else 0.0
        if op == "<":
            return x < y
        if op == ">":
            return x > y
        if op == "<=":
            return x <= y
        return x >= y
    if kind == "?":
        return evaluate(node[2] if truthy(evaluate(node[1], scope)) else node[3], scope)
    if kind == "arr":
        return [evaluate(item, scope) for item in node[1]]
    if kind == "call":
        return call_function(node[1], [evaluate(arg, scope) for arg in node[2]], scope)
    raise WidgetError("bad expression node")


def ev(value: Any, scope: dict[str, Any]) -> Any:
    """Attribute value: strings are expressions, everything else is a literal."""
    if isinstance(value, str):
        return evaluate(parse_expression(value), scope)
    return value


# --------------------------------------------------------------------- palette
def _palette_key(pal: Any) -> str:
    key = str(pal or "bwr").lower()
    return {"bwrgby": "color", "bwrgbyo": "color", "coloro": "color"}.get(key, key if key in ("bw", "bwr", "bwry", "color") else "bwr")


def theme_colors(pal: str, theme: str, accent: str = "auto") -> dict[str, Any]:
    """Colour roles of one palette x theme (mirror of themeColors in engine.js)."""
    black, white, text = INK["black"], INK["white"], INK["text"]
    red = INK["red"]
    bold = theme == "bold"
    dark = theme == "dark" or (bold and pal == "bw")
    if bold and pal != "bw":
        panel, fg, ink = red, white, white
    elif dark:
        panel, fg, ink = black, white, white
    else:
        panel, fg, ink = (white if theme == "contrast" else None), black, text
    bg = panel or white
    color_ok = pal == "color"
    on_red = bold and pal != "bw"
    hot = fg if pal == "bw" or on_red else red
    good = INK["green"] if color_ok and not on_red else fg
    cool = INK["blue"] if color_ok and not on_red else fg
    if pal == "bw" or on_red:
        warn_fill = bad_fill = fg
        if on_red and pal in ("bwry", "color"):
            warn_fill = INK["yellow"]
    elif pal == "bwr":
        warn_fill = bad_fill = red
    else:
        warn_fill, bad_fill = INK["yellow"], red
    if dark and pal == "bwr":
        hot_text = ink
    elif dark and pal in ("bwry", "color"):
        hot_text = INK["yellow"]
    elif pal == "bw" or on_red:
        hot_text = ink
    else:
        hot_text = red
    tones = {"ok": good if pal != "color" or on_red else INK["green"], "warn": warn_fill, "bad": bad_fill, "none": fg, "info": cool, "hot": hot}
    if pal == "bw":
        tones["ok"] = fg
    elif pal in ("bwr", "bwry") and not on_red:
        tones["ok"] = fg
    tonest = {"ok": ink, "warn": ink if pal != "bwr" or dark or on_red else red, "bad": hot_text, "none": ink, "info": ink, "hot": hot_text}
    return {
        "dark": dark, "panel": panel, "fg": fg, "ink": ink, "bg": bg, "hot": hot, "hott": hot_text, "ok": good, "info": cool,
        "warn": tones["warn"], "bad": tones["bad"], "_tones": tones, "_tonest": tonest,
    }


def ink_of(name: Any, fallback: Any, scope: dict[str, Any]) -> Any:
    """Colour by name, only from the inks of the palette; "auto" = fallback."""
    key = tostr(name)
    if key not in INK or key == "text":
        return fallback
    pal = scope["pal"]
    use = key
    if use == "orange" and not scope.get("orange_ok"):
        use = "red"
    if use in ("green", "blue") and pal != "color":
        use = "black"
    if use == "yellow" and pal == "bwr":
        use = "red"
    if use in ("yellow", "red") and pal == "bw":
        use = "black"
    color = INK[use]
    return scope["ink"] if color == scope["bg"] else color


def serie_of(index: Any, scope: dict[str, Any]) -> str:
    """Fill of the i-th data series: colours on colour palettes, distinguishable screens on BW and BWR."""
    fg, bg, pal = scope["fg"], scope["bg"], scope["pal"]
    on_color = scope["theme"] == "bold" and pal != "bw"

    def screen(level: str, color: str):
        return lambda: _shade_fill(scope["_out"], level, color, bg)

    if on_color:
        items = [fg, INK["black"], screen("mid", fg) if pal == "bwr" else INK["yellow"], screen("stripe", fg), screen("light", fg)]
    elif pal == "color":
        items = [INK["blue"], INK["orange"], INK["green"], INK["yellow"], INK["red"]] if scope.get("orange_ok") else [INK["blue"], INK["red"], INK["green"], INK["yellow"], fg]
    elif pal == "bwry":
        items = [fg, INK["red"], INK["yellow"], screen("mid", fg), screen("mid", INK["red"])]
    elif pal == "bwr":
        items = [fg, INK["red"], screen("mid", fg), screen("mid", INK["red"]), screen("light", fg)]
    else:
        items = [fg, screen("mid", fg), screen("stripe", fg), screen("light", fg), screen("dark", fg)]
    item = items[int(tonum(index)) % len(items)]
    return item() if callable(item) else item


def resample_list(value: Any, count: Any, mode: Any = "mean") -> list[float]:
    values = _num_list(value)
    n = int(tonum(count))
    if n <= 0 or len(values) <= n:
        return list(values)
    out: list[float] = []
    kind = tostr(mode)
    for i in range(n):
        start = (i * len(values)) // n
        end = max(start + 1, ((i + 1) * len(values)) // n)
        part = values[start:end]
        if kind == "max":
            out.append(max(part))
        elif kind == "min":
            out.append(min(part))
        elif kind == "sum":
            out.append(_add_all(part))
        else:
            out.append(_add_all(part) / len(part))
    return out


def _add_all(values: list[float]) -> float:
    # a plain left-to-right sum: Python's sum() of floats is compensated and would differ from JS in the last bit
    total = 0.0
    for value in values:
        total += value
    return total


def nice_scale(low: Any, high: Any, count: Any) -> list[float]:
    """Rounded axis bounds and step; only multiplies and divides by ten, so both ports agree to the bit."""
    lo, hi = tonum(low), tonum(high)
    if hi < lo:
        lo, hi = hi, lo
    if hi - lo < 1e-9:
        pad = max(1.0, abs(lo) * 0.1)
        lo -= pad
        hi += pad
    rough = (hi - lo) / max(1.0, tonum(count))
    mag = 1.0
    for _ in range(40):
        if not mag * 10 <= rough:
            break
        mag *= 10
    for _ in range(40):
        if not mag > rough:
            break
        mag /= 10
    f = rough / mag
    step = mag * (1 if f <= 1 else 2 if f <= 2 else 2.5 if f <= 2.5 else 5 if f <= 5 else 10)
    return [math.floor(lo / step + 1e-9) * step, math.ceil(hi / step - 1e-9) * step, step]


def histogram(value: Any, bins: Any, low: Any, high: Any) -> list[float]:
    values = [v for v in _num_list(value) if v > -1e11]
    n = max(1, min(60, int(tonum(bins))))
    out = [0.0] * n
    lo, hi = tonum(low), tonum(high)
    for v in values:
        if v < lo or v > hi:
            continue
        i = min(n - 1, math.floor((v - lo) / (hi - lo) * n)) if hi > lo else 0
        out[i] += 1
    return out


def _round9(value: float) -> float:
    return math.floor(value * 1000000000 + 0.5) / 1000000000


# ----------------------------------------------------------------------- slots
def _entity_value(entity: dict[str, Any] | None, attribute: str) -> tuple[Any, dict[str, Any]]:
    if not isinstance(entity, dict):
        return None, {}
    attrs = entity.get("attributes") if isinstance(entity.get("attributes"), dict) else (entity.get("attrs") if isinstance(entity.get("attrs"), dict) else {})
    raw = attrs.get(attribute) if attribute else entity.get("state")
    return raw, attrs


def parse_values(source: Any) -> list[float]:
    """Numbers typed straight into an element: "18, 24, 21", "1,5; 2,5" or a list."""
    if isinstance(source, list):
        out = []
        for v in source:
            if isinstance(v, (int, float)) and not isinstance(v, bool):
                if v == v:
                    out.append(float(v))
            elif _NUMBER.match(str(v).replace(",", ".", 1)):
                out.append(float(str(v).replace(",", ".", 1)))
        return out
    text = ("" if source is None else str(source)).strip()
    if not text:
        return []
    if ";" in text:
        parts = text.split(";")
    elif re.search(r"\s", text):
        parts = re.split(r",?\s+", text)
    else:
        parts = text.split(",")
    out = []
    for part in parts[:600]:
        t = part.strip().replace(",", ".", 1)
        if _NUMBER.match(t):
            out.append(float(t))
    return out


def fixed_value(cfg: dict[str, Any], kind: str) -> Any:
    """A fixed value typed into the element (no entity)."""
    if str(cfg.get("entityId") or "").strip():
        return None
    if kind == "series":
        values = parse_values(cfg.get("values"))
        return values or None
    value = cfg.get("value")
    return None if value is None or value == "" else value


def resolve_slot(name: str, spec: dict[str, Any], cfg: dict[str, Any], states: dict[str, Any], now: dict[str, Any], preview: bool, unbound: bool = True) -> dict[str, Any]:
    """Scope entries of one slot: <s> value, <s>_t text, <s>_u unit, <s>_n name, <s>_ok, <s>_on, <s>_age, <s>_s sample flag."""
    kind = spec.get("type", "number")
    entity_id = str(cfg.get("entityId") or "").strip()
    entity = states.get(entity_id) if entity_id and not preview else None
    fixed = None if preview else fixed_value(cfg, kind)
    sample = preview or (not entity_id and fixed is None and unbound)
    out: dict[str, Any] = {}
    if fixed is not None:
        raw, unit, label, age, ok, attrs = fixed, str(cfg.get("unit") or ""), str(cfg.get("name") or ""), None, True, {}
    elif not sample and not entity_id:  # an optional slot left empty while others are bound
        raw, unit, label, age, ok, attrs = None, "", "", None, False, {}
    elif sample:
        raw, unit, label, age = spec.get("sample"), str(spec.get("unit") or ""), str(spec.get("name") or ""), spec.get("age")
        ok = True
    else:
        raw, attrs = _entity_value(entity, str(cfg.get("attribute") or ""))
        text = "" if raw is None else str(raw)
        ok = entity is not None and text.strip().lower() not in UNAVAILABLE
        unit = "" if cfg.get("attribute") else str(attrs.get("unit_of_measurement") or "")
        label = str(attrs.get("friendly_name") or entity_id)
        changed = entity.get("last_changed") if isinstance(entity, dict) else None
        age = (tonum(now.get("ts")) - tonum(changed)) if isinstance(changed, (int, float)) and now.get("ts") is not None else None
        if spec.get("unit_attr"):
            unit = str(attrs.get(spec["unit_attr"]) or spec.get("unit_fallback") or "")
        if not ok:
            raw = None
    if cfg.get("unit") not in (None, ""):
        unit = str(cfg.get("unit"))
    if cfg.get("no_unit") is True:
        unit = ""
    if isinstance(cfg.get("name"), str) and cfg.get("name"):  # the user's label instead of the entity name
        label = cfg["name"]
    if kind == "number":
        value = None
        if raw is not None and not isinstance(raw, bool):
            value = float(raw) if isinstance(raw, (int, float)) else (float(str(raw).strip().replace(",", ".")) if _NUMBER.match(str(raw).strip().replace(",", ".")) else None)
        if value is not None and value == value:
            mult = cfg.get("mult")
            value = value * tonum(mult) if mult not in (None, "", 0) else value
        else:
            value, ok = None, False
        out[name] = value
        places = cfg.get("decimals")
        if places is None:
            places = spec.get("decimals")
        out[name + "_t"] = nf(value, places, now.get("lang", "cs")) if value is not None else "–"
        if truthy(cfg.get("group")):  # ready-made templates also group four digits ("3 420")
            out[name + "_t"] = re.sub(r"^(-?\d)(\d{3})(?=$|[.,])", "\\1\u00a0\\2", out[name + "_t"])
    elif kind == "list":
        source = fixed if fixed is not None else spec.get("sample") if sample else (entity.get("items") if isinstance(entity, dict) else None)
        items = [v for v in source if isinstance(v, dict)] if isinstance(source, list) else []
        ok = len(items) > 0
        out[name] = items
        out[name + "_t"] = str(len(items))
    elif kind == "series":
        own = None
        if isinstance(entity, dict):
            by_slot = entity.get("by_slot")
            own = by_slot[name] if isinstance(by_slot, dict) and name in by_slot else entity.get("series")
        source = fixed if fixed is not None else spec.get("sample") if sample else own
        numbers = [float(v) for v in source if isinstance(v, (int, float)) and not isinstance(v, bool) and v == v] if isinstance(source, list) else []
        ok = len(numbers) >= 2
        out[name] = numbers
        out[name + "_t"] = nf(numbers[-1], cfg.get("decimals"), now.get("lang", "cs")) if numbers else "–"
    elif kind == "any":
        value = None
        if raw is not None and not isinstance(raw, bool):
            probe = str(raw).strip().replace(",", ".") if not isinstance(raw, (int, float)) else raw
            if isinstance(probe, (int, float)) or _NUMBER.match(probe):
                value = float(probe)
        places = cfg.get("decimals")
        if places is None:
            places = spec.get("decimals")
        out[name] = value
        out[name + "_t"] = nf(value, places, now.get("lang", "cs")) if value is not None else (str(raw) if raw is not None and ok else "–")
    elif kind == "bool":
        text = "" if raw is None else str(raw).strip().lower()
        on = (raw is True) or (text not in OFF_STATES if cfg.get("on_mode") == "legacy" else text in ON_STATES)
        if truthy(cfg.get("invert")):
            on = not on
        out[name] = bool(on) and ok
        out[name + "_t"] = text if ok else "–"
    else:
        text = "" if raw is None or not ok else str(raw)
        out[name] = text if ok else ""
        out[name + "_t"] = text if text else "–"
    out[name + "_u"] = unit
    out[name + "_n"] = label
    out[name + "_ok"] = bool(ok)
    out[name + "_on"] = out[name] if kind == "bool" else (bool(ok) and (str(raw).strip().lower() in ON_STATES if raw is not None else False))
    out[name + "_age"] = age
    out[name + "_s"] = bool(sample)
    out[name + "_has"] = bool((sample and not (spec.get("optional") and spec.get("sample") is None)) or entity_id or fixed is not None)
    out[name + "_f"] = fixed is not None
    return out


_PATH = re.compile(r"^[Mm][MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]{1,8000}$")
_DARK_NAMES = {"black", "red", "green", "blue", "orange"}


def _icon_path(name: str) -> str | None:
    """Catalogue icon, or the path an element brought along (props.<field>_d)."""
    found = icons().get(name)
    if found:
        return found
    return name[5:] if name.startswith("path:") else None


def background_colors(colors: dict[str, Any], pal: str, name: str, orange_ok: bool) -> dict[str, Any]:
    """An element's own background (props.c_bg): text and threshold colours come from the theme that suits it."""
    if not name or name == "auto" or name not in COLOR_NAMES:
        return colors
    color = ink_of(name, None, {"pal": pal, "bg": "", "ink": "", "orange_ok": orange_ok})
    if not color:
        return colors
    dark = color not in (INK["white"], INK["yellow"])
    base = theme_colors(pal, "simple" if not dark else "dark" if color == INK["black"] else "bold")
    out = {**base, "panel": color, "bg": color}
    if dark:
        out.update({"fg": INK["white"], "ink": INK["white"], "dark": True})
    return out


def own_colors(colors: dict[str, Any], pal: str, props: dict[str, Any], orange_ok: bool) -> dict[str, Any]:
    """Colours every widget lets the user choose: text, accent and states. Unset = unchanged."""

    def pick(key: str):
        name = str(props.get(key) or "")
        if not name or name == "auto" or name not in COLOR_NAMES:
            return None
        return ink_of(name, None, {"pal": pal, "bg": colors["bg"], "ink": colors["ink"], "orange_ok": orange_ok})

    text, accent, ok_c, warn_c, bad_c = (pick(key) for key in ("c_text", "c_accent", "c_ok", "c_warn", "c_bad"))
    if not (text or accent or ok_c or warn_c or bad_c):
        return colors
    out = {**colors, "_tones": dict(colors["_tones"]), "_tonest": dict(colors["_tonest"])}
    if text:
        out.update({"fg": text, "ink": text})
        for key in ("ok", "warn", "bad", "none", "info", "hot"):
            if out["_tonest"][key] == colors["ink"]:
                out["_tonest"][key] = text
            if out["_tones"][key] == colors["fg"]:
                out["_tones"][key] = text
        if out["ok"] == colors["fg"]:
            out["ok"] = text
        if out["info"] == colors["fg"]:
            out["info"] = text
    if accent:
        out.update({"hot": accent, "hott": accent, "info": accent})
        out["_tones"].update({"hot": accent, "info": accent})
        out["_tonest"]["hot"] = accent
    for value, key in ((ok_c, "ok"), (warn_c, "warn"), (bad_c, "bad")):
        if value:
            out[key] = value
            out["_tones"][key] = value
            out["_tonest"][key] = value
    return out


def _coerce_prop(definition: dict[str, Any], value: Any, path: Any = None) -> Any:
    kind = definition.get("type", "text")
    default = definition.get("default")
    if value is None:
        value = default
    if kind in ("number", "int"):
        number = tonum(value) if isinstance(value, (int, float, str)) and not isinstance(value, bool) else tonum(default)
        if "min" in definition:
            number = max(tonum(definition["min"]), number)
        if "max" in definition:
            number = min(tonum(definition["max"]), number)
        return float(math.floor(number + 0.5)) if kind == "int" else number
    if kind == "bool":
        return bool(value) if isinstance(value, bool) else bool(default)
    if kind == "color":
        return value if value in COLOR_NAMES else (default if default is not None else "auto")
    if kind == "onum":
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            return float(value) if value == value else None
        t = value.strip().replace(",", ".", 1) if isinstance(value, str) else ""
        return float(t) if _NUMBER.match(t) else None
    if kind == "select":
        options = [o[0] if isinstance(o, list) else o for o in definition.get("options", [])]
        return value if value in options else default
    if kind == "icon":
        if value == "none":
            return "none"
        if value == "auto" and default == "auto":
            return "auto"
        if isinstance(value, str) and value in icons():
            return value
        if isinstance(path, str) and _PATH.match(path):
            return f"path:{path}"
        return default if default in icons() or default in ("none", "auto") else "help-circle-outline"
    return "" if value is None else str(value)


# ------------------------------------------------------------------- rendering
class _Out:
    def __init__(self) -> None:
        self.parts: list[str] = []
        self.defs: dict[str, str] = {}
        self.steps = 0
        self.pixels = 0

    def step(self) -> None:
        self.steps += 1
        if self.steps > MAX_STEPS:
            raise WidgetError("widget too complex")

    def runs(self, runs: Any, fill: str | None) -> None:
        self.pixels += runs.cost
        if self.pixels > MAX_PIXELS:
            raise WidgetError("widget too complex")
        if not fill:
            return
        d = runs.path()
        if d:
            self.parts.append(f'<path d="{d}" fill="{fill}" shape-rendering="crispEdges"/>')


def _shade_fill(out: _Out, level: str, color: str, paper: str | None) -> str:
    ident = f"ws-{level}-{color[1:]}-{(paper or 'none')[1:] if paper else 'none'}"
    if ident not in out.defs:
        def cell(px: int, py: int) -> str:
            return f'<rect x="{px}" y="{py}" width="1" height="1" fill="{color}"/>'
        size, tile = 2, ""
        if level == "light":
            tile = cell(0, 0)
        elif level == "mid":
            tile = cell(0, 0) + cell(1, 1)
        elif level == "dark":
            tile = cell(0, 0) + cell(1, 1) + cell(1, 0)
        elif level == "stripe":
            size, tile = 4, cell(0, 0) + cell(1, 0) + cell(1, 1) + cell(2, 1) + cell(2, 2) + cell(3, 2) + cell(3, 3) + cell(0, 3)
        else:
            size, tile = 4, cell(0, 3) + cell(1, 2) + cell(2, 1) + cell(3, 0)
        back = f'<rect width="{size}" height="{size}" fill="{paper}"/>' if paper else ""
        out.defs[ident] = f'<pattern id="{ident}" patternUnits="userSpaceOnUse" width="{size}" height="{size}" shape-rendering="crispEdges">{back}{tile}</pattern>'
    return f"url(#{ident})"


def _stroke_attr(stroke: str | None, width: float) -> str:
    return f' stroke="{stroke}" stroke-width="{fmt(width)}"' if stroke else ""


def _attr(node: dict[str, Any], key: str, scope: dict[str, Any], default: Any = None) -> Any:
    if key not in node:
        return default
    value = ev(node[key], scope)
    return default if value is None else value


def _paint(out: _Out, node: dict[str, Any], scope: dict[str, Any], key: str, default: str | None) -> str | None:
    value = _attr(node, key, scope, default)
    if value in (None, "", "none", False):
        return None
    return str(value)


def _text_node(out: _Out, scope: dict[str, Any], ox: float, oy: float, text: str, x: float, y: float, size: float, v: str, anchor: str, color: str, max_w: float, minimum: float, bold: bool) -> None:
    if not text:
        return
    shown, size3 = text, size
    if max_w:
        limit = max_w * 0.97  # safety margin: the width table is an estimate, real Arimo is up to ~3 % wider
        size3 = fit_size(text, limit, max(minimum, size), minimum, bold)
        if svg_text_width(shown, size3, bold) > limit + 0.5:
            shown = trunc_text(shown, limit, size3, bold)
    if size3 <= 12:
        bold = True  # thin 10-12 px strokes vanish in the quantiser (an "i" loses its stem); small text is always bold
    cap = size3 * CAP
    base = r0(oy + (y if v == "base" else y + cap if v == "top" else y + cap / 2))
    px = r0(ox + x)
    anchor_attr = "" if anchor == "start" else ' text-anchor="' + anchor + '"'
    out.parts.append(
        f'<text x="{px}" y="{base}" font-size="{fmt(size3)}" font-weight="{700 if bold else 400}" fill="{color}"{anchor_attr}>{escape_xml(shown)}</text>'
    )


def _draw(nodes: Any, scope: dict[str, Any], ox: float, oy: float, out: _Out) -> None:
    if not isinstance(nodes, list):
        return
    for node in nodes:
        if not isinstance(node, dict):
            continue
        out.step()
        kind = node.get("t")
        W, H = scope["w"], scope["h"]

        def num(key: str, default: float = 0.0) -> float:
            return tonum(_attr(node, key, scope, default))

        if kind == "rect":
            x, y, w, h = num("x"), num("y"), num("w", W), num("h", H)
            sw = num("sw", 1)
            rx = num("rx")
            shade = _attr(node, "shade", scope)
            fill = None
            if shade:
                fill = _shade_fill(out, tostr(shade), tostr(_attr(node, "color", scope, scope["fg"])), None if node.get("paper") == "none" else tostr(_attr(node, "paper", scope, scope["bg"])))
            else:
                fill = _paint(out, node, scope, "fill", None)
            stroke = _paint(out, node, scope, "stroke", None)
            if w <= 0 or h <= 0:
                continue
            inner = sw / 2 if stroke else 0
            crisp = "" if rx else ' shape-rendering="crispEdges"'
            rx_attr = ' rx="' + fmt(rx) + '"' if rx else ""
            out.parts.append(
                f'<rect x="{fmt(r0(ox + x) + inner)}" y="{fmt(r0(oy + y) + inner)}" width="{fmt(max(0, r0(w) - inner * 2))}" height="{fmt(max(0, r0(h) - inner * 2))}"'
                f'{rx_attr} fill="{fill or "none"}"{_stroke_attr(stroke, sw)}{crisp}/>'
            )
        elif kind == "text":
            _text_node(
                out, scope, ox, oy, tostr(_attr(node, "text", scope, "")), num("x"), num("y"), num("size", 12), tostr(_attr(node, "v", scope, "mid")),
                tostr(_attr(node, "anchor", scope, "start")), tostr(_attr(node, "color", scope, scope["ink"])), num("maxw"), num("min", MIN_TEXT), truthy(_attr(node, "bold", scope, True)),
            )
        elif kind == "para":
            size, x, y, width = num("size", 12), num("x"), num("y"), num("w", W)
            bold = truthy(_attr(node, "bold", scope, True))
            lines = wrap_text(_attr(node, "text", scope, ""), width, size, bold, num("lines", 0))
            step = r0(size * num("lh", 1.2))
            anchor = tostr(_attr(node, "anchor", scope, "start"))
            ax = x + (width / 2 if anchor == "middle" else width if anchor == "end" else 0)
            color = tostr(_attr(node, "color", scope, scope["ink"]))
            for index, line in enumerate(lines):
                _text_node(out, scope, ox, oy, line, ax, y + index * step, size, "top", anchor, color, 0, MIN_TEXT, bold)
        elif kind == "bignum":
            _bignum(out, node, scope, ox, oy)
        elif kind == "line":
            x1, y1, x2, y2 = num("x1"), num("y1"), num("x2"), num("y2")
            color, sw = tostr(_attr(node, "color", scope, scope["fg"])), max(1, num("sw", 1))
            if x1 == x2:
                out.parts.append(f'<rect x="{r0(ox + x1 - sw / 2)}" y="{r0(oy + min(y1, y2))}" width="{fmt(r0(sw))}" height="{r0(abs(y2 - y1))}" fill="{color}" shape-rendering="crispEdges"/>')
            elif y1 == y2:
                out.parts.append(f'<rect x="{r0(ox + min(x1, x2))}" y="{r0(oy + y1 - sw / 2)}" width="{r0(abs(x2 - x1))}" height="{fmt(r0(sw))}" fill="{color}" shape-rendering="crispEdges"/>')
            else:
                out.parts.append(f'<line x1="{fmt(ox + x1)}" y1="{fmt(oy + y1)}" x2="{fmt(ox + x2)}" y2="{fmt(oy + y2)}" stroke="{color}" stroke-width="{fmt(sw)}"/>')
        elif kind == "circle":
            shade = _attr(node, "shade", scope)
            fill = _shade_fill(out, tostr(shade), tostr(_attr(node, "color", scope, scope["fg"])), None) if shade else _paint(out, node, scope, "fill", None)
            stroke = _paint(out, node, scope, "stroke", None)
            sw = num("sw", 1)
            r = num("r") - (sw / 2 if stroke else 0)
            if r > 0:
                out.parts.append(f'<circle cx="{fmt(ox + num("cx"))}" cy="{fmt(oy + num("cy"))}" r="{fmt(r)}" fill="{fill or "none"}"{_stroke_attr(stroke, sw)}/>')
        elif kind == "arc":
            cx, cy, r, a0, a1 = ox + num("cx"), oy + num("cy"), num("r"), num("a0"), num("a1")
            sw, color = max(1, num("sw", 2)), tostr(_attr(node, "color", scope, scope["fg"]))
            cap = "round" if tostr(_attr(node, "cap", scope, "butt")) == "round" else "butt"
            if r <= 0 or a1 - a0 <= 0.01:
                continue
            if a1 - a0 >= 359.99:
                out.parts.append(f'<circle cx="{fmt(cx)}" cy="{fmt(cy)}" r="{fmt(r)}" fill="none" stroke="{color}" stroke-width="{fmt(sw)}"/>')
            else:
                def pt(angle: float) -> tuple[float, float]:
                    rad = angle * (math.pi / 180)
                    return cx + r * math.sin(rad), cy - r * math.cos(rad)
                (sx, sy), (ex, ey) = pt(a0), pt(a1)
                out.parts.append(
                    f'<path d="M{fmt(sx)} {fmt(sy)}A{fmt(r)} {fmt(r)} 0 {1 if a1 - a0 > 180 else 0} 1 {fmt(ex)} {fmt(ey)}" fill="none" stroke="{color}" stroke-width="{fmt(sw)}" stroke-linecap="{cap}"/>'
                )
        elif kind == "poly":
            pts = _num_list(_attr(node, "pts", scope, []))
            if len(pts) < 4:
                continue
            coords = " ".join(f"{fmt(ox + pts[i])},{fmt(oy + pts[i + 1])}" for i in range(0, len(pts) - 1, 2))
            fill = _paint(out, node, scope, "fill", None)
            stroke = _paint(out, node, scope, "stroke", None)
            tag = "polygon" if truthy(_attr(node, "close", scope, False)) else "polyline"
            line_attr = _stroke_attr(stroke, num("sw", 2)) + ' stroke-linejoin="round" stroke-linecap="round"' if stroke else ""
            out.parts.append(f'<{tag} points="{coords}" fill="{fill or "none"}"{line_attr}/>')
        elif kind in ("box", "sector", "trace", "region"):
            _shape(out, node, kind, scope, ox, oy)
        elif kind == "icon":
            _icon(out, node, scope, ox, oy)
        elif kind == "qr":
            _qr(out, node, scope, ox, oy)
        elif kind in ("group", "cols", "rows", "let", "if", "for"):
            _container(out, node, kind, scope, ox, oy)
        else:
            raise WidgetError(f"unknown node {kind}")


def _shape(out: _Out, node: dict[str, Any], kind: str, scope: dict[str, Any], ox: float, oy: float) -> None:
    def num(key: str, default: float = 0.0) -> float:
        return tonum(_attr(node, key, scope, default))

    if kind == "box":
        sw = num("sw", 0)
        stroke = _paint(out, node, scope, "stroke", None)
        fill, edge = box_runs(r0(ox + num("x")), r0(oy + num("y")), num("w", scope["w"]), num("h", scope["h"]), num("r"), max(1, sw) if stroke else 0)
        out.runs(fill, _paint(out, node, scope, "fill", None))
        if stroke:
            out.runs(edge, stroke)
    elif kind == "sector":
        r = num("r")
        out.runs(sector_runs(ox + num("cx"), oy + num("cy"), r, num("th", r), num("a0"), num("a1", 360)), _paint(out, node, scope, "fill", scope["fg"]))
    else:
        source = _num_list(_attr(node, "pts", scope, []))
        pts = [v + (oy if i % 2 else ox) for i, v in enumerate(source)]
        if kind == "trace":
            out.runs(trace_runs(pts, num("sw", 1)), _paint(out, node, scope, "color", scope["fg"]))
        else:
            out.runs(region_runs(pts), _paint(out, node, scope, "fill", scope["fg"]))


def _qr(out: _Out, node: dict[str, Any], scope: dict[str, Any], ox: float, oy: float) -> None:
    """QR code as one path of horizontal runs, whole-pixel modules, centred in a size x size box."""
    matrix = make_matrix(tostr(_attr(node, "text", scope, "")), tostr(_attr(node, "level", scope, "M")))
    if not matrix:
        return
    x, y, size = tonum(_attr(node, "x", scope, 0)), tonum(_attr(node, "y", scope, 0)), tonum(_attr(node, "size", scope, 64))
    quiet = int(tonum(_attr(node, "quiet", scope, 1)))
    count = len(matrix)
    px = int(size // (count + 2 * quiet))
    if px < 1:
        return
    total = px * (count + 2 * quiet)
    left, top = r0(ox + x + (size - total) / 2), r0(oy + y + (size - total) / 2)
    paper = _paint(out, node, scope, "paper", scope["bg"])
    if paper:
        out.parts.append(f'<rect x="{left}" y="{top}" width="{total}" height="{total}" fill="{paper}" shape-rendering="crispEdges"/>')
    d = []
    for r, row in enumerate(matrix):
        c = 0
        while c < count:
            if row[c]:
                start = c
                while c < count and row[c]:
                    c += 1
                d.append(f"M{left + (start + quiet) * px} {top + (r + quiet) * px}h{(c - start) * px}v{px}h-{(c - start) * px}z")
            else:
                c += 1
    color = tostr(_attr(node, "color", scope, scope["fg"]))
    out.parts.append(f'<path d="{"".join(d)}" fill="{color}" shape-rendering="crispEdges"/>')


def _icon(out: _Out, node: dict[str, Any], scope: dict[str, Any], ox: float, oy: float) -> None:
    name = tostr(_attr(node, "name", scope, ""))
    if name == "none":
        return
    path = _icon_path(name) or icons().get("help-circle-outline")
    if not path:
        return
    size = max(8, r0(tonum(_attr(node, "size", scope, 24))))
    x, y = r0(ox + tonum(_attr(node, "x", scope, 0))), r0(oy + tonum(_attr(node, "y", scope, 0)))
    color = tostr(_attr(node, "color", scope, scope["fg"]))
    scale = fmt(size / 24)
    plastic = scope["pal"] in ("bwry", "color") and size >= 28 and truthy(_attr(node, "shadow", scope, True)) and scope["fg"] == INK["black"]
    px = 1 if size < 56 else r0(size / 40)
    if plastic:  # same rules as icons-glyph.js: 28-55 px one shadow, from 56 px outline and a light top band
        shade = _shade_fill(out, "mid", INK["black"], None)
        out.parts.append(f'<path d="{path}" transform="translate({x + px} {y + px}) scale({scale})" fill="{shade}"/>')
    outline = f' stroke="{INK["black"]}" stroke-width="{fmt(px * 24 / size)}" stroke-linejoin="round"' if plastic and size >= 56 else ""
    out.parts.append(f'<path d="{path}" transform="translate({x} {y}) scale({scale})" fill="{color}"{outline}/>')
    if plastic and size >= 56:
        ident = f"ws-hl-{x}-{y}-{size}"
        out.defs[ident] = f'<clipPath id="{ident}"><rect x="{x}" y="{y}" width="{size}" height="{r0(size * 0.3)}"/></clipPath>'
        out.parts.append(f'<path d="{path}" transform="translate({x} {y}) scale({scale})" fill="{_shade_fill(out, "light", INK["white"], None)}" clip-path="url(#{ident})"/>')


def _bignum(out: _Out, node: dict[str, Any], scope: dict[str, Any], ox: float, oy: float) -> None:
    """Big number + small unit on one baseline, as large as the box allows (hero of most widgets)."""
    x, y, w, h = (tonum(_attr(node, k, scope, d)) for k, d in (("x", 0), ("y", 0), ("w", scope["w"]), ("h", scope["h"])))
    number, unit = tostr(_attr(node, "text", scope, "")), tostr(_attr(node, "unit", scope, ""))
    anchor = tostr(_attr(node, "anchor", scope, "start"))
    v = tostr(_attr(node, "v", scope, "mid"))
    color = tostr(_attr(node, "color", scope, scope["ink"]))
    ucolor = tostr(_attr(node, "ucolor", scope, color))
    top_size = tonum(_attr(node, "max", scope, 400))
    gap = tonum(_attr(node, "gap", scope, 0))
    ratio = tonum(_attr(node, "uratio", scope, 0.42))
    index = 0
    for position, candidate in enumerate(GOOD_SIZES):
        if candidate <= min(top_size, h / CAP):
            index = position
    size = GOOD_SIZES[index]
    minimum = tonum(_attr(node, "min", scope, MIN_TEXT))
    while index > 0 and GOOD_SIZES[index] > minimum:
        size = GOOD_SIZES[index]
        usize = max(MIN_TEXT, _snap_down(size * ratio)) if unit else 0
        width = svg_text_width(number, size, True) + ((gap or max(2, size // 8)) + svg_text_width(unit, usize, True) if unit else 0)
        if width <= w * 0.97 and size * CAP <= h + 0.01:
            break
        index -= 1
    size = max(minimum, GOOD_SIZES[index])
    usize = max(MIN_TEXT, _snap_down(size * ratio)) if unit else 0
    gap_px = (gap or max(2, size // 8)) if unit else 0
    nw = svg_text_width(number, size, True)
    uw = svg_text_width(unit, usize, True) if unit else 0
    total = nw + (gap_px + uw if unit else 0)
    left = x + (w - total) / 2 if anchor == "middle" else x + w - total if anchor == "end" else x
    cap = size * CAP
    base = y + (h if v == "bottom" else cap + (h - cap) / 2 if v == "mid" else cap)
    _text_node(out, scope, ox, oy, number, left, base, size, "base", "start", color, 0, minimum, True)
    if unit:
        _text_node(out, scope, ox, oy, unit, left + nw + gap_px, base, usize, "base", "start", ucolor, max(0, x + w - (left + nw + gap_px)), MIN_TEXT, True)
    scope["_bignum"] = {"size": size, "w": total}


def _container(out: _Out, node: dict[str, Any], kind: str, scope: dict[str, Any], ox: float, oy: float) -> None:
    children = node.get("children") or []
    if kind == "let":
        inner = dict(scope)
        for key, expression in (node.get("vars") or {}).items():
            inner[key] = ev(expression, inner)
        _draw(children, inner, ox, oy, out)
    elif kind == "if":
        branch = children if truthy(ev(node.get("cond", False), scope)) else (node.get("else") or [])
        _draw(branch, scope, ox, oy, out)
    elif kind == "for":
        source = ev(node.get("in"), scope) if node.get("in") is not None else None
        items = source if isinstance(source, list) else [float(i) for i in range(int(max(0, min(MAX_LOOP, tonum(ev(node.get("n", 0), scope))))))]
        for index, item in enumerate(items[:MAX_LOOP]):
            inner = dict(scope)
            inner[str(node.get("i", "i"))] = float(index)
            inner[str(node.get("item", "item"))] = item
            _draw(children, inner, ox, oy, out)
    elif kind == "group":
        x, y = tonum(ev(node.get("x", 0), scope)), tonum(ev(node.get("y", 0), scope))
        w, h = tonum(ev(node.get("w", scope["w"]), scope)), tonum(ev(node.get("h", scope["h"]), scope))
        inner = dict(scope)
        inner["w"], inner["h"] = max(0.0, w), max(0.0, h)
        if truthy(ev(node.get("clip", False), scope)):
            sub = _Out()
            sub.defs, sub.steps, sub.pixels = out.defs, out.steps, out.pixels
            _draw(children, inner, 0, 0, sub)
            out.steps, out.pixels = sub.steps, sub.pixels
            out.parts.append(f'<svg x="{r0(ox + x)}" y="{r0(oy + y)}" width="{r0(w)}" height="{r0(h)}" viewBox="0 0 {r0(w)} {r0(h)}" overflow="hidden">{"".join(sub.parts)}</svg>')
        else:
            _draw(children, inner, ox + x, oy + y, out)
    else:  # cols / rows
        fractions = [tonum(v) for v in (ev(node.get("fr", [1]), scope) or [1])]
        gap = tonum(ev(node.get("gap", 0), scope))
        horizontal = kind == "cols"
        total = sum(fractions) or 1
        room = max(0.0, (scope["w"] if horizontal else scope["h"]) - gap * (len(fractions) - 1))
        pos = 0.0
        full = scope["w"] if horizontal else scope["h"]
        for index, fraction in enumerate(fractions):
            size = full - pos if index == len(fractions) - 1 else float(r0(room * fraction / total))
            child = children[index] if index < len(children) else None
            if child is not None:
                inner = dict(scope)
                inner["w"], inner["h"] = (size, scope["h"]) if horizontal else (scope["w"], size)
                _draw(child if isinstance(child, list) else [child], inner, ox + (pos if horizontal else 0), oy + (0 if horizontal else pos), out)
            pos += size + gap


def size_class(w: float, h: float) -> tuple[str, int, str]:
    if w < 64 or h < 32:
        cls = 0
    elif h < 56 or w < 110:
        cls = 1
    elif h < 96 or w < 170:
        cls = 2
    elif h < 170:
        cls = 3
    else:
        cls = 4
    aspect = w / max(1, h)
    shape = "wide" if aspect >= 1.9 else "land" if aspect >= 1.45 else "square" if aspect >= 0.87 else "tall"
    return ("xs", "s", "m", "l", "xl")[cls], cls, shape


def build_scope(spec: dict[str, Any], element: dict[str, Any], ctx: dict[str, Any], w: int, h: int, pal: str, theme: str, out: Any = None) -> dict[str, Any]:
    orange_ok = str(ctx.get("pal") or "").lower() in ("coloro", "bwrgbyo")
    own = str(element["props"].get("c_bg") or "") if isinstance(element.get("props"), dict) else ""
    own_props = element.get("props") if isinstance(element.get("props"), dict) else {}
    colors = own_colors(background_colors(theme_colors(pal, theme), pal, own, orange_ok), pal, own_props, orange_ok)
    g = max(4, min(16, r0(min(w, h) / 16 / 4) * 4))
    pad = 0 if theme == "simple" else g
    inner_w, inner_h = max(1, w - pad * 2), max(1, h - pad * 2)
    sz, szi, shape = size_class(inner_w, inner_h)
    scope: dict[str, Any] = {
        "w": float(inner_w), "h": float(inner_h), "W": float(w), "H": float(h), "g": float(g), "p": float(max(2, r0(g / 2))), "pad": float(pad),
        "sz": sz, "szi": float(szi), "shape": shape, "pal": pal, "theme": theme, "lang": ctx.get("lang", "cs"),
        "yellow": INK["yellow"], "red": INK["red"], "green": INK["green"], "blue": INK["blue"], "white": INK["white"], "black": INK["black"],
        "_out": out, "PI": math.pi, "stroke": float(1 if min(inner_w, inner_h) < 100 else 2),
        "orange": INK["orange"], "orange_ok": orange_ok, "custom_bg": bool(own and own != "auto"),
        "_props": own_props,
    }
    scope.update(colors)
    scope["accent"] = colors["hot"]
    now = ctx.get("now") or {}
    for key in ("y", "mo", "d", "h", "mi", "s", "wd", "off"):
        scope["now_" + key] = float(now.get(key, 0))
    props = element.get("props") if isinstance(element.get("props"), dict) else {}
    for key, definition in (spec.get("props") or {}).items():
        scope[key] = _coerce_prop(definition, props.get(key), props.get(f"{key}_d"))
    bindings = element.get("bindings") if isinstance(element.get("bindings"), dict) else {}
    states = ctx.get("states") if isinstance(ctx.get("states"), dict) else {}
    slot_ctx = dict(now)
    slot_ctx["lang"] = scope["lang"]
    cfgs: dict[str, dict[str, Any]] = {}
    for key, definition in (spec.get("slots") or {}).items():
        cfg = bindings.get(key) if isinstance(bindings.get(key), dict) else {}
        link = definition.get("link")
        if link and not str(cfg.get("entityId") or "").strip():
            parent = bindings.get(link) if isinstance(bindings.get(link), dict) else {}
            cfg = {**cfg, "entityId": parent.get("entityId"), "attribute": definition.get("attribute", "")}
        cfgs[key] = cfg
    unbound = not any(str(cfg.get("entityId") or "").strip() or fixed_value(cfg, (spec["slots"][key] or {}).get("type", "number")) is not None for key, cfg in cfgs.items())
    for key, definition in (spec.get("slots") or {}).items():
        scope.update(resolve_slot(key, definition, cfgs[key], states, slot_ctx, bool(ctx.get("preview")), unbound))
    for key, expression in (spec.get("let") or {}).items():
        scope[key] = ev(expression, scope)
    return scope


def error_svg(w: int, h: int, origin: tuple[int, int] | None = None, text: str = "Chyba widgetu", bare: bool = False) -> str:
    size = max(MIN_TEXT, min(14, h // 3))
    return _wrap_svg(w, h, origin, "", f'<rect x="0.5" y="0.5" width="{max(0, w - 1)}" height="{max(0, h - 1)}" fill="#ffffff" stroke="#000000"/>'
                     f'<text x="{w // 2}" y="{h // 2 + size // 3}" font-size="{size}" font-weight="700" fill="#000000" text-anchor="middle">{escape_xml(text)}</text>', bare)


def _wrap_svg(w: int, h: int, origin: tuple[int, int] | None, defs: str, body: str, bare: bool = False) -> str:
    if bare:  # panel preview: sized by CSS, the send path adds xmlns/width/height itself
        return f'<svg class="template-component-visual" viewBox="0 0 {w} {h}" font-family="{FONT}" overflow="hidden">{f"<defs>{defs}</defs>" if defs else ""}{body}</svg>'
    place = f' x="{origin[0]}" y="{origin[1]}"' if origin else ' xmlns="http://www.w3.org/2000/svg"'
    return f'<svg{place} width="{w}" height="{h}" viewBox="0 0 {w} {h}" font-family="{FONT}" overflow="hidden">{f"<defs>{defs}</defs>" if defs else ""}{body}</svg>'


def render_widget(spec: dict[str, Any], element: dict[str, Any], ctx: dict[str, Any]) -> str:
    """Whole widget as one <svg> element of width x height. `ctx`: w, h, pal, states, now, lang, preview, origin."""
    w = int(max(8, min(MAX_SIDE, r0(tonum(ctx.get("w", 148))))))
    h = int(max(8, min(MAX_SIDE, r0(tonum(ctx.get("h", 64))))))
    origin = ctx.get("origin")
    try:
        pal = _palette_key(ctx.get("pal"))
        props = element.get("props") if isinstance(element.get("props"), dict) else {}
        theme = str(props.get("theme") or element.get("theme") or "simple")
        if theme not in ("simple", "contrast", "bold", "dark"):
            theme = "simple"
        out = _Out()
        scope = build_scope(spec, element, ctx, w, h, pal, theme, out)
        pad = int(scope["pad"])
        rx = float(max(2, r0(scope["g"] * 0.75)))
        if scope["custom_bg"] and scope["panel"]:
            # an element's own background: square under the simple theme, rounded like the others otherwise
            corner = ' shape-rendering="crispEdges"' if theme == "simple" else f' rx="{fmt(rx)}"'
            out.parts.append(f'<rect x="0" y="0" width="{w}" height="{h}"{corner} fill="{scope["panel"]}"/>')
            if theme == "contrast":
                out.parts.append(f'<rect x="1" y="1" width="{w - 2}" height="{h - 2}" rx="{fmt(rx)}" fill="none" stroke="{scope["fg"]}" stroke-width="2"/>')
        elif scope["panel"]:
            if theme == "contrast":
                out.parts.append(f'<rect x="1" y="1" width="{w - 2}" height="{h - 2}" rx="{fmt(rx)}" fill="{scope["panel"]}" stroke="{scope["fg"]}" stroke-width="2"/>')
            else:
                out.parts.append(f'<rect x="0" y="0" width="{w}" height="{h}" rx="{fmt(rx)}" fill="{scope["panel"]}"/>')
                if theme == "bold" and pal == "bw":
                    out.parts.append(f'<rect x="3" y="3" width="{w - 6}" height="{h - 6}" rx="{fmt(max(1, rx - 2))}" fill="none" stroke="{scope["fg"]}" stroke-width="1"/>')
        _draw(spec.get("draw"), scope, pad, pad, out)
        return _wrap_svg(w, h, origin, "".join(out.defs.values()), "".join(out.parts), bool(ctx.get("bare")))
    except Exception as exc:  # a bad spec or input must never break the editor or a refresh
        _LOGGER.warning("Widget %s failed: %s", spec.get("id") if isinstance(spec, dict) else "?", exc)
        return error_svg(w, h, origin, "Chyba widgetu", bool(ctx.get("bare")))


__all__ = ["WidgetError", "error_svg", "evaluate", "icons", "nf", "parse_expression", "render_widget", "resolve_slot", "size_class", "theme_colors"]

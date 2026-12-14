"""Pixel-exact widget shapes (Python half of frontend/widgets/shapes.js).

Gauges and charts are not drawn with vector arcs and strokes (the browser and resvg would each
anti-alias them their own way, giving ragged edges after the e-ink quantiser and a different picture
after an automatic refresh) but straight to whole pixels: one path of small rectangles with
crispEdges. Both halves only add, multiply, divide and take square roots (exactly rounded in both
languages) and round the angle directions to integers, so the output is identical to the character.
"""

from __future__ import annotations

import math

LIMIT = 2416
MAX_COST = 6_000_000


def _r0(value: float) -> int:
    return int(math.floor(value + 0.5))


def quarter(value: float) -> float:
    return _r0(value * 4) / 4


def _clamp(value: float, low: float, high: float) -> float:
    return low if value < low else high if value > high else value


class Runs:
    def __init__(self) -> None:
        self.rows: dict[int, list[list[int]]] = {}
        self.cost = 0

    def add(self, y: int, x0: int, x1: int) -> None:
        """Pixels [x0, x1) of row y."""
        a, b = max(-16, x0), min(LIMIT, x1)
        if b <= a or y < -16 or y >= LIMIT:
            return
        self.rows.setdefault(y, []).append([a, b])

    def path(self) -> str:
        done: list[list[int]] = []
        opened: dict[tuple[int, int], list[int]] = {}
        last: int | None = None
        for y in sorted(self.rows):
            merged: list[list[int]] = []
            for a, b in sorted(self.rows[y]):
                if merged and a <= merged[-1][1]:
                    if b > merged[-1][1]:
                        merged[-1][1] = b
                else:
                    merged.append([a, b])
            following: dict[tuple[int, int], list[int]] = {}
            for a, b in merged:
                key = (a, b)
                previous = opened.pop(key, None) if last == y - 1 else None
                following[key] = previous if previous else [y, a, b, y]
                following[key][3] = y
            done.extend(opened.values())
            opened = following
            last = y
        done.extend(opened.values())
        done.sort(key=lambda item: (item[0], item[1]))
        return "".join(f"M{a} {y0}h{b - a}v{y1 - y0 + 1}h{a - b}z" for y0, a, b, y1 in done)


# ------------------------------------------------------------- rounded rectangle
def _inset(row: int, h: int, r: int) -> int:
    if r <= 0:
        return 0
    centre = row + 0.5
    dy = 0.0
    if centre < r:
        dy = r - centre
    elif centre > h - r:
        dy = centre - (h - r)
    if dy <= 0:
        return 0
    return max(0, _r0(r - math.sqrt(max(0.0, r * r - dy * dy))))


def box_runs(x: float, y: float, w: float, h: float, radius: float, sw: float) -> tuple[Runs, Runs]:
    fill, edge = Runs(), Runs()
    X, Y, W, H = _r0(x), _r0(y), _r0(w), _r0(h)
    if W <= 0 or H <= 0:
        return fill, edge
    r = int(_clamp(_r0(radius), 0, min(W, H) // 2))
    s = max(0, _r0(sw))
    iw, ih, ir = W - 2 * s, H - 2 * s, max(0, r - s)
    for row in range(max(0, -16 - Y), min(H, LIMIT - Y)):
        inset = _inset(row, H, r)
        a, b = X + inset, X + W - inset
        fill.cost += 1
        inner = row - s
        if s > 0 and 0 <= inner < ih and iw > 0:
            ii = _inset(inner, ih, ir)
            c, d = X + s + ii, X + s + iw - ii
            fill.add(Y + row, c, d)
            edge.add(Y + row, a, c)
            edge.add(Y + row, d, b)
        elif s > 0:
            edge.add(Y + row, a, b)
        else:
            fill.add(Y + row, a, b)
    return fill, edge


# ------------------------------------------------------------- annulus / sector
def _direction(deg: float) -> tuple[int, int]:
    return _r0(math.sin(deg * (math.pi / 180)) * 100000), -_r0(math.cos(deg * (math.pi / 180)) * 100000)


def sector_runs(cx: float, cy: float, r: float, th: float, a0: float, a1: float) -> Runs:
    """Angles in degrees clockwise from twelve o'clock; th >= r makes a full pie slice."""
    out = Runs()
    X, Y, R, T = quarter(cx), quarter(cy), quarter(r), quarter(th)
    sweep = a1 - a0
    if not R > 0 or not T > 0 or not sweep > 0.01:
        return out
    full = sweep >= 359.99
    ux, uy = _direction(a0)
    vx, vy = _direction(a1)
    inner = max(0.0, R - T)
    outer2, inner2 = R * R, inner * inner
    narrow = sweep <= 180
    top, bottom = max(-16, math.floor(Y - R)), min(LIMIT, math.ceil(Y + R))
    min_x, max_x = -16, LIMIT
    if not full:  # a narrow sector: walk only its bounding box
        xs, ys = [], []
        for dx, dy in ((ux, uy), (vx, vy)):
            for rad in (R, inner):
                xs.append(X + (rad * dx) / 100000)
                ys.append(Y + (rad * dy) / 100000)
        k = math.ceil(a0 / 90)
        while k * 90 <= a1:
            dx, dy = ((0, -1), (1, 0), (0, 1), (-1, 0))[k % 4]
            xs.append(X + R * dx)
            ys.append(Y + R * dy)
            k += 1
        top, bottom = max(top, math.floor(min(ys) - 1.5)), min(bottom, math.ceil(max(ys) + 1.5))
        min_x, max_x = max(min_x, math.floor(min(xs) - 1.5)), min(max_x, math.ceil(max(xs) + 1.5))
    for row in range(top, bottom):
        py = row + 0.5 - Y
        if py * py > outer2:
            continue
        half = math.sqrt(outer2 - py * py)
        left, right = max(min_x, math.floor(X - half - 0.5)), min(max_x, math.ceil(X + half + 0.5))
        hole = math.sqrt(inner2 - py * py) if py * py < inner2 else 0.0
        start: int | None = None
        col = left
        while col < right:
            px = col + 0.5 - X
            d2 = px * px + py * py
            inside = d2 <= outer2 and d2 >= inner2
            if inside and not full:
                c0, c1 = ux * py - uy * px, vx * py - vy * px
                inside = (c0 >= 0 and c1 < 0) if narrow else (c0 >= 0 or c1 < 0)
            out.cost += 1
            if inside:
                if start is None:
                    start = col
            elif start is not None:
                out.add(row, start, col)
                start = None
            if hole > 2 and start is None and px < 0 and -px < hole - 1:  # skip the middle of the hole
                col = max(col + 1, math.floor(X + hole - 1.5))
                continue
            col += 1
        if start is not None:
            out.add(row, start, right)
    return out


# ------------------------------------------------------------- thick polyline
def trace_runs(points: list[float], sw: float) -> Runs:
    out = Runs()
    pts = [(quarter(points[i]), quarter(points[i + 1])) for i in range(0, len(points) - 1, 2)]
    if not pts:
        return out
    radius = max(1, _r0(sw)) / 2
    limit2 = radius * radius + radius * 0.5
    reach = radius + 1
    for k in range(max(1, len(pts) - 1)):
        ax, ay = pts[k]
        bx, by = pts[min(k + 1, len(pts) - 1)]
        dx, dy = bx - ax, by - ay
        len2 = dx * dx + dy * dy
        for row in range(max(-16, math.floor(min(ay, by) - reach)), min(LIMIT, math.ceil(max(ay, by) + reach))):
            yc = row + 0.5
            lo, hi = min(ax, bx), max(ax, bx)
            if dy != 0:
                t0, t1 = (yc - reach - ay) / dy, (yc + reach - ay) / dy
                if t0 > t1:
                    t0, t1 = t1, t0
                t0, t1 = _clamp(t0, 0, 1), _clamp(t1, 0, 1)
                p, q = ax + dx * t0, ax + dx * t1
                lo, hi = min(p, q), max(p, q)
            left, right = max(-16, math.floor(lo - reach)), min(LIMIT, math.ceil(hi + reach))
            start: int | None = None
            for col in range(left, right):
                xc = col + 0.5
                t = _clamp(((xc - ax) * dx + (yc - ay) * dy) / len2, 0, 1) if len2 > 0 else 0
                ex, ey = xc - (ax + dx * t), yc - (ay + dy * t)
                out.cost += 1
                if ex * ex + ey * ey <= limit2:
                    if start is None:
                        start = col
                elif start is not None:
                    out.add(row, start, col)
                    start = None
            if start is not None:
                out.add(row, start, right)
        if out.cost > MAX_COST:
            break
    return out


# ------------------------------------------------------------- filled polygon
def region_runs(points: list[float]) -> Runs:
    out = Runs()
    pts = [(quarter(points[i]), quarter(points[i + 1])) for i in range(0, len(points) - 1, 2)]
    if len(pts) < 3:
        return out
    low = min(y for _x, y in pts)
    high = max(y for _x, y in pts)
    for row in range(max(-16, math.floor(low)), min(LIMIT, math.ceil(high))):
        yc = row + 0.5
        cuts = []
        for i in range(len(pts)):
            ax, ay = pts[i]
            bx, by = pts[(i + 1) % len(pts)]
            out.cost += 1
            if (ay <= yc < by) or (by <= yc < ay):
                cuts.append(ax + ((yc - ay) * (bx - ax)) / (by - ay))
        cuts.sort()
        for i in range(0, len(cuts) - 1, 2):
            out.add(row, math.ceil(cuts[i] - 0.5), math.ceil(cuts[i + 1] - 0.5))
        if out.cost > MAX_COST:
            break
    return out

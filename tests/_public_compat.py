"""Shared helpers for the tests carried over from the public repository.

Those tests load single integration modules under a throw-away package name and
plant stand-ins for Home Assistant (and sometimes for real third-party
libraries) in ``sys.modules``. Two things differ in the redesign:

* ``queue.py`` and ``automation.py`` now import ``virtual_displays``,
  ``palettes`` and others, which read many more names from ``const`` than the
  hand-written stubs provide. ``const.py`` has no imports of its own, so the
  real file is loaded instead (``load_real_const``).
* The redesign's own tests (``test_network_fallback`` …) need the real
  ``aiohttp``. A stub left behind in ``sys.modules`` by an earlier test file
  would break them when everything runs in one process
  (``python3 -m unittest discover -s tests``), so ``restores_modules`` puts the
  original entries back once the module under test has been loaded.
"""

from __future__ import annotations

import functools
import importlib.util
import sys
import types
from pathlib import Path


def load_real_const(module_name: str, component: Path, **overrides) -> types.ModuleType:
    """Load the integration's real const.py under ``module_name``.

    The caller registers it in ``sys.modules`` (and may override single names,
    for example PANEL_VERSION) exactly as it did with its former stub.
    """
    spec = importlib.util.spec_from_file_location(module_name, Path(component) / "const.py")
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    for key, value in overrides.items():
        setattr(module, key, value)
    return module


def _matching(names: tuple[str, ...]) -> dict[str, types.ModuleType]:
    return {
        key: module
        for key, module in list(sys.modules.items())
        if any(key == name or key.startswith(name + ".") for name in names)
    }


def restores_modules(*names: str):
    """Decorator: undo what the wrapped loader did to these ``sys.modules`` entries.

    The module the loader returns keeps its references to the stand-ins it was
    imported with; only the global table goes back to what it was, so later
    test files import the real library.
    """

    def decorate(function):
        @functools.wraps(function)
        def wrapper(*args, **kwargs):
            before = _matching(names)
            try:
                return function(*args, **kwargs)
            finally:
                for key in _matching(names):
                    if key not in before:
                        del sys.modules[key]
                sys.modules.update(before)

        return wrapper

    return decorate

"""Load single top-level functions/classes out of integration modules.

Used by the backend audit tests: the module is parsed, only the requested
definitions are executed in a private namespace, and nothing is planted in
``sys.modules`` (so no test pollution).
"""

from __future__ import annotations

import ast
from pathlib import Path
from typing import Any

COMPONENT = Path(__file__).resolve().parents[1] / "custom_components" / "dratek_eink"


def load_defs(module_file: str, names: list[str], namespace: dict[str, Any] | None = None) -> dict[str, Any]:
    source = (COMPONENT / module_file).read_text(encoding="utf-8")
    tree = ast.parse(source)
    wanted = [
        node
        for node in tree.body
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))
        and node.name in names
    ]
    found = {node.name for node in wanted}
    missing = set(names) - found
    if missing:
        raise AssertionError(f"{module_file}: missing {sorted(missing)}")
    scope: dict[str, Any] = {"__name__": "audit_" + module_file}
    scope.update(namespace or {})
    module = ast.Module(body=wanted, type_ignores=[])
    exec(compile(module, module_file, "exec"), scope)
    return scope


def load_method(module_file: str, class_name: str, method: str, namespace: dict[str, Any] | None = None):
    """Return an (async) method of a class as a plain function taking ``self``."""
    source = (COMPONENT / module_file).read_text(encoding="utf-8")
    for node in ast.parse(source).body:
        if isinstance(node, ast.ClassDef) and node.name == class_name:
            for item in node.body:
                if isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef)) and item.name == method:
                    item.decorator_list = []
                    scope: dict[str, Any] = dict(namespace or {})
                    exec(compile(ast.Module(body=[item], type_ignores=[]), module_file, "exec"), scope)
                    return scope[method]
    raise AssertionError(f"{class_name}.{method} not found in {module_file}")


def load_assigns(module_file: str, names: list[str], namespace: dict[str, Any] | None = None) -> dict[str, Any]:
    """Execute only the named top-level assignments of a module."""
    source = (COMPONENT / module_file).read_text(encoding="utf-8")
    wanted = [
        node
        for node in ast.parse(source).body
        if isinstance(node, ast.Assign)
        and any(isinstance(t, ast.Name) and t.id in names for t in node.targets)
    ]
    scope: dict[str, Any] = dict(namespace or {})
    exec(compile(ast.Module(body=wanted, type_ignores=[]), module_file, "exec"), scope)
    missing = set(names) - set(scope)
    if missing:
        raise AssertionError(f"{module_file}: missing {sorted(missing)}")
    return scope

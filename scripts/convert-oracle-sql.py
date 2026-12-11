#!/usr/bin/env python3
"""Turn legacy OracleSql.cs string constants into lib/oracle/sql.js.

The C# file builds SQL with verbatim strings, concatenation, and
AccountExclusionQueryBuilder.Apply. This script preserves that order so the
Node module exposes the same strings the business-rule tests assert on.
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
SRC = ROOT / "legacy/src/Icewireless.AccountServiceDashboard.Infrastructure/Oracle/OracleSql.cs"
OUT = ROOT / "lib/oracle/sql.js"


def read_expr(src: str, i: int):
    parts = []
    n = len(src)
    while i < n:
        while i < n and src[i] in " \t\r\n":
            i += 1
        if i >= n:
            break
        if src.startswith("AccountExclusionQueryBuilder.Apply(", i):
            i += len("AccountExclusionQueryBuilder.Apply(")
            inner, i = read_expr(src, i)
            if i < n and src[i] == ")":
                i += 1
            parts.append(("apply", inner))
        elif src[i : i + 2] == '@"':
            i += 2
            buf = []
            while i < n:
                if src[i] == '"':
                    if i + 1 < n and src[i + 1] == '"':
                        buf.append('"')
                        i += 2
                        continue
                    i += 1
                    break
                buf.append(src[i])
                i += 1
            parts.append(("str", "".join(buf)))
        elif src[i] == '"':
            i += 1
            buf = []
            while i < n and src[i] != '"':
                if src[i] == "\\" and i + 1 < n:
                    buf.append(src[i + 1])
                    i += 2
                    continue
                buf.append(src[i])
                i += 1
            i += 1
            parts.append(("str", "".join(buf)))
        elif src[i] == "$" and i + 1 < n and src[i + 1 : i + 3] == '@"':
            i += 3
            buf = []
            while i < n:
                if src[i] == '"':
                    if i + 1 < n and src[i + 1] == '"':
                        buf.append('"')
                        i += 2
                        continue
                    i += 1
                    break
                buf.append(src[i])
                i += 1
            text = "".join(buf)
            text = text.replace("{ExcludedProductCode}", "ICENP_MASTER")
            parts.append(("str", text))
        elif src[i].isalpha() or src[i] == "_":
            j = i
            while j < n and (src[j].isalnum() or src[j] == "_"):
                j += 1
            parts.append(("name", src[i:j]))
            i = j
        elif src[i] == "+":
            i += 1
            continue
        elif src[i] == ";":
            i += 1
            break
        elif src[i] == ")":
            break
        else:
            raise SystemExit(f"Unexpected {src[i]!r} at {i}: {src[i:i+40]!r}")
        while i < n and src[i] in " \t\r\n":
            i += 1
        if i < n and src[i] == "+":
            i += 1
            continue
        if i < n and src[i] == ";":
            i += 1
        break
    return parts, i


def js_string(text: str) -> str:
    return "`" + text.replace("\\", "\\\\").replace("`", "\\`").replace("${", "\\${") + "`"


def emit_parts(parts) -> str:
    bits = []
    for kind, val in parts:
        if kind == "str":
            bits.append(js_string(val))
        elif kind == "name":
            bits.append(f"sql.{val}")
        elif kind == "apply":
            bits.append(f"apply({emit_parts(val)})")
        else:
            raise SystemExit(kind)
    return " + ".join(bits) if bits else '""'


def main():
    src = SRC.read_text(encoding="utf-8")
    decls = []
    for m in re.finditer(r"public\s+(?:const|static readonly)\s+string\s+(\w+)\s*=\s*", src):
        parts, _ = read_expr(src, m.end())
        decls.append((m.group(1), parts))
    if len(decls) < 20:
        raise SystemExit(f"only parsed {len(decls)} declarations")
    lines = [
        "'use strict';",
        "",
        "const { apply } = require('./exclusion-builder');",
        "",
        "/** Generated from legacy OracleSql.cs. Do not edit by hand. */",
        "const sql = {};",
        "",
    ]
    for name, parts in decls:
        lines.append(f"sql.{name} = {emit_parts(parts)};")
    lines.append("")
    lines.append("module.exports = sql;")
    lines.append("")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text("\n".join(lines), encoding="utf-8")
    print(f"wrote {OUT} ({len(decls)} constants)")


if __name__ == "__main__":
    main()

# Lists t('...') keys used in src that have no Arabic text (portal i18n or src/i18n/strings).
import re, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
known = set()
for f in [root/'src/portal/lib/i18n.ts', root/'src/portal/lib/chat-strings.ts', *(root/'src/i18n/strings').glob('*.ts')]:
    known |= set(re.findall(r"""['"]((?:[^'"\\]|\\.)+)['"]\s*:\s*[\['"]""", f.read_text(encoding='utf-8')))
    known |= set(re.findall(r'''^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:\s*[\['"]''', f.read_text(encoding='utf-8'), re.M))
    known |= set(re.findall(r'''"((?:[^"\\]|\\.)+)"\s*:\s*[\['"]''', f.read_text(encoding='utf-8')))
used = {}
for f in (root/'src').rglob('*.tsx'):
    for k in re.findall(r"""\bt\(\s*'((?:[^'\\]|\\.)+)'""", f.read_text(encoding='utf-8')) + re.findall(r'''\bt\(\s*"((?:[^"\\]|\\.)+)"''', f.read_text(encoding='utf-8')):
        used.setdefault(k, f.name)
missing = sorted(k for k in used if k not in known)
for k in missing: print(f'{k}\t{used[k]}')
print(len(missing), 'missing')

# Keys passed indirectly: form fields, confirm popups, table columns, and t(a ? 'x' : 'y').
soft = {}
for f in (root/'src').rglob('*.tsx'):
    if 'portal' in f.parts: continue
    s = f.read_text(encoding='utf-8')
    ks = re.findall(r"""\b(?:label|title|message|confirmLabel|help|submitLabel)\s*[:=]\s*'((?:[^'\\]|\\.)+)'""", s)
    ks += re.findall(r'''\b(?:label|title|message|confirmLabel|help|submitLabel)\s*[:=]\s*"((?:[^"\\]|\\.)+)"''', s)
    for arg in re.findall(r"\bt\(([^()]*\?[^()]*)\)", s):
        ks += re.findall(r"'((?:[^'\\]|\\.)+)'", arg) + re.findall(r'"((?:[^"\\]|\\.)+)"', arg)
    for k in ks:
        if re.search(r'[A-Za-z]', k) and ' ' in k or (k[:1].isupper() and k.isalpha()):
            soft.setdefault(k.replace("\\'", "'"), f.name)
soft_missing = sorted(k for k in soft if k not in known and k not in used)
for k in soft_missing: print(f'SOFT {k}\t{soft[k]}')
print(len(soft_missing), 'soft missing')

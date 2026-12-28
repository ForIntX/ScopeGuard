"""Create local .env keys with Python's standard library; preserve existing values."""
import base64
import re
from pathlib import Path
from secrets import token_bytes, token_urlsafe

root = Path(__file__).resolve().parents[1]
path = root / '.env'
text = path.read_text() if path.exists() else (root / '.env.example').read_text()
values = {
    'JWT_SECRET': lambda: token_urlsafe(48),
    'INTEGRATION_ENCRYPTION_KEY': lambda: base64.urlsafe_b64encode(token_bytes(32)).decode(),
}
for key, generate in values.items():
    pattern = rf'(?m)^(?:export\s+)?{key}\s*=(.*)$'
    match = re.search(pattern, text)
    current = match.group(1).strip().strip("\"'") if match else ''
    if current and not current.startswith('#'):
        continue
    line = f'{key}={generate()}'
    text = (
        re.sub(pattern, lambda _: line, text, count=1)
        if match
        else text.rstrip() + '\n' + line + '\n'
    )
path.write_text(text)
path.chmod(0o600)
print('Local configuration ready; existing settings preserved. No secrets displayed.')

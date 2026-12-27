from pathlib import Path
exec(Path('tests/stage4d1-audit/statsdir.py').read_text(encoding='utf-8-sig'))
root=Path('backups/timing3')
pre=post=out=Path('docs/stage4d3')

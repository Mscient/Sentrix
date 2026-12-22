"""Package the source without live state, credentials, project ID or platform secrets."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
root = Path(__file__).resolve().parent
target = root/'public'/'UPI-Guard-Lab.zip'
files = ['README.md','verify.mjs','access-test.mjs','package.json','package-lock.json','package-lab.py','next.config.ts','tsconfig.json','cloudflare-env.d.ts','drizzle.config.ts','postcss.config.mjs','vite.config.ts','.gitignore']
for folder in ('app','worker','db','lib','scripts','drizzle','vendor','core','public'):
    files.extend(p.relative_to(root).as_posix() for p in sorted((root / folder).rglob('*')) if p.is_file() and p.suffix in {'.ts','.mts','.tsx','.js','.mjs','.css','.woff','.svg','.md','.sql','.txt','.json'})
with ZipFile(target,'w',ZIP_DEFLATED) as z:
    z.writestr('.openai/hosting.json','{"d1":"DB","r2":null}')
    for name in files:
        z.write(root / name,name)
with ZipFile(target) as z:
    assert z.testzip() is None
    assert not any((b'appgp'+b'rj_') in z.read(n) for n in z.namelist() if not n.endswith('.woff'))
print('Verified',target.name,target.stat().st_size,'bytes')

import pymupdf
from pathlib import Path
source = Path('attached_assets/0_%D7%9C%D7%91%D7%99%D7%90.pdf_1794591038464.pdf')
out = Path('.agents/outputs/real-shared-tala')
doc = pymupdf.open(source)
for index, page in enumerate(doc, start=1):
    pix = page.get_pixmap(matrix=pymupdf.Matrix(1.35, 1.35), alpha=False)
    pix.save(out / f'page-{index}.png')
print(f'Rendered {len(doc)} pages to {out}')

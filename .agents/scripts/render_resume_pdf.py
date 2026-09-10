from pathlib import Path
import fitz

source = Path("attached_assets/0_Senen_Atamni_Resume_1789055596033.pdf")
output_dir = Path(".agents/outputs/resume-pages")
output_dir.mkdir(parents=True, exist_ok=True)

document = fitz.open(source)
for index, page in enumerate(document, start=1):
    pixmap = page.get_pixmap(matrix=fitz.Matrix(2, 2), alpha=False)
    pixmap.save(output_dir / f"page-{index}.png")

print(f"rendered {document.page_count} page(s) to {output_dir}")
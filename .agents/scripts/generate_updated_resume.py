"""Generate matching, single-column resume files without changing the app."""
from pathlib import Path
import json
from html import escape
from zipfile import ZipFile, ZIP_DEFLATED
import pymupdf

OUT = Path(".agents/outputs/updated-resume")
OUT.mkdir(parents=True, exist_ok=True)
blocks = [
    ("name", "Senen Atamni"),
    ("headline", "Software Developer | Backend & AI-Enabled Applications"),
    ("contact", "Israel | 050-2433322 | senenatamnii@gmail.com"),
    ("contact", "linkedin.com/in/senen-atamni | github.com/SenenAtamna | sracode.com"),
    ("section", "PROFILE"),
    ("body", "Software developer with a Python backend foundation and hands-on experience building StepUp, an AI-assisted therapy documentation platform. Combines a nursing background with AI-assisted development to translate clinical workflows into web and mobile software."),
    ("section", "FEATURED PROJECT"),
    ("project", "StepUp | Therapy Documentation & Care Planning"),
    ("subtitle", "Independent software project | AI-assisted development"),
    ("body", "A Hebrew, right-to-left platform for therapists and special-education professionals to manage patient records, document sessions and prepare individualized education plans (IEPs)."),
    ("bullet", "Developed a React and TypeScript web application backed by an Express API and Supabase, with a React Native / Expo companion app."),
    ("bullet", "Built profession-specific session forms for six disciplines, connecting structured observations, approved goals and editable AI-generated report drafts."),
    ("bullet", "Integrated server-side OpenAI workflows for report and IEP drafting, with targeted identifier redaction before AI requests and clinician review of generated content."),
    ("bullet", "Implemented patient-access controls, Supabase authentication, row-level security checks and controlled document-sharing workflows."),
    ("bullet", "Added treatment scheduling, progress tracking, IEP version history and Word document export to support day-to-day clinical documentation."),
    ("bullet", "Used Vitest regression tests, TypeScript checks and automated build checks to validate changes across a pnpm monorepo; managed application deployment on Replit."),
    ("section", "TECHNICAL SKILLS"),
    ("skill", "Backend: Python, FastAPI, Flask, Node.js, Express, REST APIs"),
    ("skill", "Web & mobile: TypeScript, JavaScript, React, Vite, React Native, Expo"),
    ("skill", "Data & access: SQL, PostgreSQL, Supabase, authentication, row-level security"),
    ("skill", "AI & delivery: OpenAI integration, AI-assisted development, Vitest, Git, Replit"),
    ("section", "EDUCATION"),
    ("education", "Backend Development — Python Intensive | 2024–2025"),
    ("education", "B.A. in Nursing | 2012–2016"),
]
(OUT / "resume-data.json").write_text(json.dumps(blocks, ensure_ascii=False, indent=2))

# PDF: searchable text, standard fonts, no columns, photos or decorative icons.
doc = pymupdf.open()
page = doc.new_page(width=612, height=792)
left, right, y = 42, 570, 39
navy, ink, muted = (0.10, 0.20, 0.32), (0.15, 0.18, 0.22), (0.35, 0.40, 0.46)
specs = {
    "name": (25, "hebo", 31, 0, 1),
    "headline": (11.5, "hebo", 15, 0, 5),
    "contact": (8.5, "helv", 12, 0, 0),
    "section": (10, "hebo", 14, 14, 5),
    "project": (11, "hebo", 15, 0, 1),
    "subtitle": (9, "heit", 13, 0, 5),
    "body": (10, "helv", 14, 0, 6),
    "bullet": (10, "helv", 14, 0, 5),
    "skill": (9.5, "helv", 14, 0, 1),
    "education": (10, "helv", 14, 0, 3),
}

def wrap(text, width, size, font):
    lines, line = [], ""
    for word in text.split():
        candidate = (line + " " + word).strip()
        if pymupdf.get_text_length(candidate, fontname=font, fontsize=size) > width:
            lines.append(line)
            line = word
        else:
            line = candidate
    if line:
        lines.append(line)
    return lines

for kind, text in blocks:
    size, font, line_height, before, after = specs[kind]
    y += before
    color = navy if kind in ("name", "headline", "section", "project") else muted if kind in ("contact", "subtitle") else ink
    x = left + (11 if kind == "bullet" else 0)
    if kind == "bullet":
        page.draw_circle((left + 3, y + size * .6), 1.5, color=navy, fill=navy)
    for line in wrap(text, right-x, size, font):
        page.insert_text((x, y+size), line, fontname=font, fontsize=size, color=color)
        y += line_height
    if kind == "section":
        page.draw_line((left, y+1), (right, y+1), color=(.80,.84,.88), width=.5)
    y += after
assert y < 754, f"Resume overflow: bottom={y}"
doc.set_metadata({"title": "Senen Atamni — Resume", "author": "Senen Atamni"})
doc.save(OUT / "Senen_Atamni_Resume.pdf")
page.get_pixmap(matrix=pymupdf.Matrix(1.6, 1.6), alpha=False).save(OUT / "preview.png")

# Editable Word document, using the same content and point-based spacing.
paras = []
for kind, text in blocks:
    size, font, height, before, after = specs[kind]
    color = "193352" if kind in ("name", "headline", "section", "project") else "262E38"
    indent = '<w:ind w:left="220" w:hanging="180"/>' if kind == "bullet" else ""
    border = '<w:pBdr><w:bottom w:val="single" w:sz="4" w:color="CCD6E0"/></w:pBdr>' if kind == "section" else ""
    props = f'<w:pPr><w:spacing w:before="{int(before*20)}" w:after="{int(after*20)}" w:line="{int(height*20)}" w:lineRule="exact"/>{indent}{border}<w:keepLines/></w:pPr>'
    bold = "<w:b/>" if font == "hebo" else ""
    italic = "<w:i/>" if font == "heit" else ""
    text = ("• " if kind == "bullet" else "") + text
    paras.append(f'<w:p>{props}<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="{int(size*2)}"/><w:color w:val="{color}"/>{bold}{italic}</w:rPr><w:t xml:space="preserve">{escape(text)}</w:t></w:r></w:p>')
document = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + ''.join(paras) + '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="780" w:right="840" w:bottom="780" w:left="840" w:header="0" w:footer="0"/></w:sectPr></w:body></w:document>'
with ZipFile(OUT / "Senen_Atamni_Resume.docx", "w", ZIP_DEFLATED) as z:
    z.writestr("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
    z.writestr("_rels/.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
    z.writestr("word/document.xml", document)
print(f"Generated PDF and DOCX; PDF bottom={y:.1f}pt, pages={len(doc)}")
from html import escape
from io import BytesIO
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def build_pdf(snapshot):
    font = "Helvetica"
    font_path = Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")
    if font_path.exists():
        if "ScopeGuard" not in pdfmetrics.getRegisteredFontNames():
            pdfmetrics.registerFont(TTFont("ScopeGuard", str(font_path)))
        font = "ScopeGuard"
    styles = getSampleStyleSheet()
    body = ParagraphStyle(
        "SGBody",
        parent=styles["BodyText"],
        fontName=font,
        fontSize=9,
        leading=15,
        textColor=colors.HexColor("#405771"),
    )
    heading = ParagraphStyle(
        "SGHeading",
        parent=body,
        fontSize=18,
        leading=24,
        textColor=colors.HexColor("#10243a"),
        spaceAfter=14,
    )
    subheading = ParagraphStyle(
        "SGSubheading", parent=body, fontSize=12, leading=18, spaceBefore=16, spaceAfter=8
    )
    output = BytesIO()
    document = SimpleDocTemplate(output, pagesize=A4, topMargin=40, bottomMargin=40)
    content = [
        Paragraph("ScopeGuard · Sprint Raporu", heading),
        Paragraph(escape(snapshot["project_name"] + " / " + snapshot["sprint_name"]), subheading),
        Paragraph("Oluşturulma: " + escape(snapshot["generated_at"]), body),
        Spacer(1, 15),
    ]

    def value(score):
        return str(score) + " / 100" if score is not None else "Analiz yapılmadı"

    rows = [
        ["Sprint uyumu", "Güvenlik", "Kod kalitesi"],
        [
            value(snapshot["analysis"]["score"]),
            value(snapshot["security_score"]),
            value(snapshot["quality_score"]),
        ],
    ]
    table = Table(
        [[Paragraph(escape(text), body) for text in row] for row in rows], colWidths=[170, 170, 170]
    )
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#edf3fb")),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 12),
                ("TOPPADDING", (0, 0), (-1, -1), 12),
            ]
        )
    )
    content += [
        table,
        Paragraph("Sprint hedefi", subheading),
        Paragraph(escape(snapshot["goal"]), body),
        Paragraph("Yönetici özeti", subheading),
        Paragraph(escape(snapshot["analysis"]["explanation"]), body),
        Paragraph("Skor bileşenleri", subheading),
    ]
    for label, key in [
        ("Görev tamamlama (%40)", "task_completion_score"),
        ("Commit/PR uyumu (%30)", "code_alignment_score"),
        ("Semantik uyum (%20)", "semantic_alignment_score"),
        ("Kapsam dışı iş cezası (en fazla 10)", "unplanned_work_penalty"),
    ]:
        content.append(Paragraph(escape(f"{label}: {snapshot['analysis'][key]}"), body))
    content.append(Paragraph("Öncelikli bulgular ve öneriler", subheading))
    if not snapshot["findings"]:
        content.append(
            Paragraph(
                "Rapora dahil aktif bulgu yok. Kod analizi yapılmadıysa "
                "bu sonuç güvenlik garantisi değildir.",
                body,
            )
        )
    for finding in snapshot["findings"][:20]:
        content += [
            Paragraph(escape(f"[{finding['severity']}] {finding['title']}"), subheading),
            Paragraph(escape(f"{finding['file_path']}:{finding['line_number']}"), body),
            Paragraph(escape(finding["description"]), body),
            Paragraph("Öneri: " + escape(finding["recommendation"]), body),
        ]
    analysis = snapshot["analysis"]
    method = (
        f"Semantik uyumu {analysis.get('provider') or 'LLM'} değerlendirdi. "
        if analysis.get("ai_generated")
        else "Sprint semantik uyumu deterministik kelime eşleştirmesiyle hesaplanmıştır. "
    )
    content += [
        Paragraph("Yöntem ve sınırlar", subheading),
        Paragraph(
            escape(method)
            + "Kod bulguları insan tarafından doğrulanmalıdır. Depo analizinde en fazla "
            "20 dosya incelenir. Bu rapor oluşturulduğu andaki verinin bir kopyasıdır.",
            body,
        ),
    ]
    document.build(content)
    return output.getvalue()

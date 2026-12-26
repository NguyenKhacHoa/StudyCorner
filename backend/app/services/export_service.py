from __future__ import annotations

import csv
import html
import io
from typing import Any

import pymupdf
from docx import Document


def _format_answer_text(question: dict[str, Any]) -> str:
    q_type = str(question.get("question_type") or "")
    sub_questions = question.get("sub_questions") or []
    if q_type == "long_answer" and isinstance(sub_questions, list) and sub_questions:
        parts = []
        for sq in sub_questions:
            if isinstance(sq, dict):
                label = str(sq.get("label") or "")
                ans = str(sq.get("answer") or "").strip()
                parts.append(f"{label}) {ans}")
        return " | ".join(parts)

    correct = [str(a) for a in (question.get("correct_answers") or [])]
    options = question.get("options") or []
    opt_map = {
        str(o.get("id")): f"{o.get('label', o.get('id'))}. {o.get('content', '')}"
        for o in options
        if isinstance(o, dict)
    }
    if not correct:
        return ""
    return "; ".join(opt_map.get(c, c) for c in correct)


def export_quiz_to_docx(
    *,
    title: str,
    subject_tag: str | None,
    questions: list[dict[str, Any]],
    include_answers: bool = True,
) -> bytes:
    """Xuất bộ đề sang file Word (.docx) trình bày sạch đẹp."""
    doc = Document()
    doc.add_heading(title, level=1)
    if subject_tag:
        doc.add_paragraph(f"Môn học / Chủ đề: {subject_tag}")
    doc.add_paragraph(f"Tổng số câu hỏi: {len(questions)}")

    for idx, q in enumerate(questions, start=1):
        stem = str(q.get("stem") or "").strip()
        context = str(q.get("context_text") or "").strip()
        if context and q.get("question_type") == "long_answer":
            p_ctx = doc.add_paragraph()
            run_lbl = p_ctx.add_run("Tình huống: ")
            run_lbl.bold = True
            p_ctx.add_run(context)

        p_q = doc.add_paragraph()
        run_num = p_q.add_run(f"Câu {idx}: ")
        run_num.bold = True
        p_q.add_run(stem)

        for opt in q.get("options") or []:
            if isinstance(opt, dict):
                doc.add_paragraph(
                    f"    {opt.get('label', opt.get('id'))}. {opt.get('content', '')}"
                )

        if q.get("question_type") == "long_answer":
            for sq in q.get("sub_questions") or []:
                if isinstance(sq, dict):
                    doc.add_paragraph(
                        f"    {sq.get('label', '')}) {sq.get('prompt', '')}"
                    )

    if include_answers:
        doc.add_page_break()
        doc.add_heading("ĐÁP ÁN & GIẢI THÍCH", level=1)
        for idx, q in enumerate(questions, start=1):
            ans_text = _format_answer_text(q) or "(Chưa có đáp án)"
            p_ans = doc.add_paragraph()
            run_a = p_ans.add_run(f"Câu {idx}: ")
            run_a.bold = True
            p_ans.add_run(ans_text)

            exp = str(q.get("ai_explanation") or q.get("explanation") or "").strip()
            if exp:
                doc.add_paragraph(f"    Giải thích: {exp}")

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def export_quiz_to_pdf(
    *,
    title: str,
    subject_tag: str | None,
    questions: list[dict[str, Any]],
    include_answers: bool = True,
) -> bytes:
    """Xuất bộ đề sang PDF in được hỗ trợ đầy đủ tiếng Việt Unicode bằng PyMuPDF Story."""
    blocks: list[str] = [
        f"<h1>{html.escape(title)}</h1>",
    ]
    meta_parts = [f"Tổng số câu: {len(questions)}"]
    if subject_tag:
        meta_parts.insert(0, f"Môn học: {html.escape(subject_tag)}")
    blocks.append(f"<p class='meta'>{' · '.join(meta_parts)}</p>")

    for idx, q in enumerate(questions, start=1):
        stem = html.escape(str(q.get("stem") or "").strip())
        context = html.escape(str(q.get("context_text") or "").strip())
        blocks.append("<div class='q'>")
        if context and q.get("question_type") == "long_answer":
            blocks.append(f"<p class='ctx'><b>Tình huống:</b> {context}</p>")
        blocks.append(f"<p><b>Câu {idx}:</b> {stem}</p>")

        options = q.get("options") or []
        if options:
            blocks.append("<ul>")
            for opt in options:
                if isinstance(opt, dict):
                    lbl = html.escape(str(opt.get("label") or opt.get("id") or ""))
                    cnt = html.escape(str(opt.get("content") or ""))
                    blocks.append(f"<li><b>{lbl}.</b> {cnt}</li>")
            blocks.append("</ul>")

        if q.get("question_type") == "long_answer":
            subs = q.get("sub_questions") or []
            if subs:
                blocks.append("<ul>")
                for sq in subs:
                    if isinstance(sq, dict):
                        lbl = html.escape(str(sq.get("label") or ""))
                        pr = html.escape(str(sq.get("prompt") or ""))
                        blocks.append(f"<li><b>{lbl})</b> {pr}</li>")
                blocks.append("</ul>")
        blocks.append("</div>")

    if include_answers:
        blocks.append("<h2>ĐÁP ÁN &amp; GIẢI THÍCH</h2>")
        for idx, q in enumerate(questions, start=1):
            ans = html.escape(_format_answer_text(q) or "(Chưa có đáp án)")
            exp = html.escape(
                str(q.get("ai_explanation") or q.get("explanation") or "").strip()
            )
            blocks.append(f"<p><b>Câu {idx}:</b> {ans}</p>")
            if exp:
                blocks.append(f"<p class='exp'>Giải thích: {exp}</p>")

    html_doc = f"""
    <html>
      <head>
        <style>
          body {{ font-family: sans-serif; font-size: 11pt; line-height: 1.45; color: #111; }}
          h1 {{ font-size: 16pt; margin-bottom: 4pt; }}
          h2 {{ font-size: 13pt; margin-top: 16pt; border-top: 1px solid #ccc; padding-top: 8pt; }}
          .meta {{ font-size: 10pt; color: #555; margin-bottom: 12pt; }}
          .q {{ margin-bottom: 10pt; }}
          .ctx {{ background: #f3f6fb; padding: 6pt; font-size: 10pt; }}
          .exp {{ font-size: 10pt; color: #333; margin-left: 12pt; }}
          ul {{ margin-top: 3pt; margin-bottom: 6pt; padding-left: 18pt; list-style-type: none; }}
        </style>
      </head>
      <body>{''.join(blocks)}</body>
    </html>
    """

    story = pymupdf.Story(html=html_doc)
    writer = pymupdf.DocumentWriter(out_buf := io.BytesIO())
    mediabox = pymupdf.paper_rect("a4")
    where = mediabox + (36, 36, -36, -36)
    more = True
    while more:
        dev = writer.begin_page(mediabox)
        more, _ = story.place(where)
        story.draw(dev)
        writer.end_page()
    writer.close()
    return out_buf.getvalue()


def export_quiz_to_csv(
    *,
    subject_tag: str | None,
    questions: list[dict[str, Any]],
    include_answers: bool = True,
) -> bytes:
    """Xuất CSV chuẩn UTF-8 with BOM (Question, Answer, Explanation, Tags) tương thích Anki / Excel."""
    text_buf = io.StringIO()
    writer = csv.writer(text_buf)
    writer.writerow(["Question", "Answer", "Explanation", "Tags"])

    base_tag = (subject_tag or "StudyCorner").replace(" ", "_")
    for q in questions:
        stem = str(q.get("stem") or "").strip()
        options = q.get("options") or []
        if options:
            opts_str = "\n".join(
                f"{o.get('label', o.get('id'))}. {o.get('content', '')}"
                for o in options
                if isinstance(o, dict)
            )
            question_col = f"{stem}\n{opts_str}"
        else:
            question_col = stem

        ans_col = _format_answer_text(q) if include_answers else ""
        exp_col = (
            str(q.get("ai_explanation") or q.get("explanation") or "").strip()
            if include_answers
            else ""
        )
        q_type = str(q.get("question_type") or "")
        tags_col = f"{base_tag} {q_type}".strip()
        writer.writerow([question_col, ans_col, exp_col, tags_col])

    return ("\ufeff" + text_buf.getvalue()).encode("utf-8")

---
name: office-documents
description: Read, create, and verify Word documents, Excel workbooks, PowerPoint decks, and PDFs in the current workspace.
---

Use Python 3 in the current workspace. Use `docx` for .docx, `openpyxl` for .xlsx, `pptx` for .pptx, and `pypdf` for PDF pages and metadata. Use a separate output path when editing a user-supplied file.

- For a Word document, preserve styles and table structure. Reopen the output and inspect headings and the relevant paragraphs or cells.
- For a workbook, preserve formulas and existing worksheets. Use `data_only=False` when loading an editable workbook. Reopen your output to check worksheet names, formulas, and representative cells.
- For a presentation, preserve slide size and theme. Check slide count and the text in each edited shape after saving.
- For a PDF, check the page count and extract text from representative output pages. Request V-Lens OCR through the vos-platform skill when the pages contain scans.

Use the vos-platform skill to locate the current account's V-Office files and retrieve them into the workspace before editing.

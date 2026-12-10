---
name: reimbursement
description: Fill the company expense reimbursement workbook from invoices, receipts, and supporting documents on VOS. 用户从 @ 选择报销、在微信用 /报销 或说「我要报销」，以及提交报销票据或确认出单时使用。
---

# Expense reimbursement · 费用报销

Run all commands from the active OpenChamber project's root. Reports, original documents,
and workbooks stay under that project's `reimbursements/`.

```sh
python3 /usr/local/lib/openchamber/vos-skills/reimbursement/scripts/reimbursement.py <command>
```

1. Start when the user selects this skill or says “我要报销”. Accept the
   applicant, department, category and files in any order. The template
   accepts 研发, 生产制造, 销售, and 管理 as categories. 差旅费 is an expense
   subject. Omit a zero advance and use the same task for the entire report.
   Web users can attach the whole batch in the first message with the skill
   selected. Begin review after processing that batch unless they say more
   files are coming. Weixin files may arrive as
   separate messages. Acknowledge each batch and wait for “发完了” / “All files sent” to review the
   complete batch. The expected count is optional and helps identify missing
   files. Apply the saved OCR preference without asking the user to name an
   OCR model each time. Then run `status` first. Reuse a matching open report, or run
   `init --applicant "<name>"` and retain the returned ID. Pass `--app <id>`
   to subsequent commands. Department and category default to the user's
   settings, then to the most recent report. Leave missing values pending.
2. Record each file. Use `add <path> --kind attachment` for itineraries and
   other supporting documents that do not require an invoice row. For invoices:
   - In `cloud` mode, run `text <path>` for PDFs. If the fields are unavailable
     in the text, try `extract <path>` for railway XML, then render unreadable
     PDF pages with `pdftoppm` to a temporary directory and read the images
     using OpenChamber's Read tool. Use Read directly for image uploads. If the
     model cannot read the image, ask the user for the missing fields.
     Pass verified fields via `add <path> --fields '<JSON object>'` or
     `--fields-file <json-file>`.
   - In `local` mode, use `add <path>`. The CLI reads railway XML or invokes
     V-Lens, depending on the file. Explicitly provided fields work in either
     mode. Only change modes or models when the user asks.
   - In `scheduler` mode, run `ocr <path>` for each image or unreadable PDF
     page. The CLI returns OCR text and the selected model. Use `--page N`
     for a later PDF page. Read useful PDF text and railway XML first unless
     the user explicitly asks to exercise OCR. Supply verified fields with
     `add --fields`. Use `config --recognition scheduler --scheduler-model auto`
     only at the user's request. An explicit one-off request for Scheduler OCR
     can use `ocr` without changing their settings. The V-Scheduler OCR
     candidates decide how `auto` is routed. For V-Lens Auto directly, use
     `ocr <path> --model v-lens-auto` with V-Scheduler 0.0.177 and V-Lens
     0.1.21 or later. The concrete model and quality-based retries are handled
     by V-Lens. Persist `--scheduler-model v-lens-auto` only if requested.
   - The fields are `invoice_number`, `issue_date`, `total_with_tax`,
     `invoice_type`, `seller_name`, `item_name`, `amount`, `tax_amount`,
     and boolean `is_red`. The first three are required. Use only values
     verified against the source. Use 普通发票 for a railway e-ticket.
   - A repeated file in the same report is acknowledged without adding a row.
     The same 20-digit electronic invoice number also counts as a repeat
     when the sender provides another scan or a different copy.
     If another report has the file, use that report or archive it only after
     the user confirms that the earlier report should be voided.
3. After each batch, acknowledge the number of files received and invoice
   rows admitted. Distinguish supporting files, duplicate invoices and
   recognition errors. When the user gives an expected count, reconcile it
   before exporting. Keep the same report when missing files arrive.
   Suggest submitting the original batch in the web conversation when an IM
   upload omits files. When the user has finished sending documents, use
   `subjects` and fill expense subjects that are clear from the invoice and
   stated purpose. Summarize the selections and ask once about unresolved
   fields, including genuinely ambiguous subjects. In the review, list received
   originals, invoice and supporting-document counts, invoice totals, suggested
   subjects, and anything still missing or unrecognized. Save corrections with
   `update --app <id> --header department=<value>` or
   `update --app <id> --row <number> --field subject=<value>`.
   Wait for the user's explicit confirmation after presenting the review.
   “发完了” means intake is complete. “确认出单” / “Confirm export” authorizes export after review.
   If a correction changes the reviewed result, show the revised result before exporting.
4. After confirmation run `fill --app <id> --package`. Share the returned
   `path` and `zip_path` as clickable workspace file links. The ZIP includes
   the same company workbook and only the originals admitted to this report.
   An explicit request for XLSX alone can use `fill --app <id>` instead.
   In a bound Weixin private chat, OpenChamber uses the two workspace links to
   deliver native file cards after the turn. The same short confirmation is
   sufficient. Do not describe a workspace path as a Weixin download URL or
   claim the files were sent from the assistant reply. The form leaves approvals
   and signatures blank. To change
   amounts, update the report and regenerate the workbook so the uppercase
   amount stays in sync. If the user asks for online editing, use the
   `vos-platform` skill to upload a copy under a distinct name, then direct the
   user to that file under V-Office → My Documents. If V-Office is unavailable,
   the downloadable file remains in the project.

#!/usr/bin/env python3
"""Reimbursement workflow: materials, recognised fields, form rows, one xlsx.

Recognition choice belongs to the user's setting, not to this script: ``local``
asks V-Lens for the fields, ``cloud`` expects the Session model to supply them.
Failures are reported back to the caller; this script never escalates or falls
back on its own.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from decimal import Decimal, InvalidOperation
from pathlib import Path

try:
    import fcntl
except ImportError:  # pragma: no cover
    fcntl = None

SKILL_ROOT = Path(__file__).resolve().parent.parent
ROOT = Path.cwd() / "reimbursements"
TEMPLATE = SKILL_ROOT / "assets" / "费用报销单模板一.xlsx"
POLICY_PATH = SKILL_ROOT / "assets" / "policy.json"
POLICY_FIELDS = {"policy_kind", "policy_units", "policy_city_tier", "policy_group"}
ENDPOINT = "/v-lens/api/invoices/extract"

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fill_form  # noqa: E402
from vos_overrides import APP_NAME, CAPABILITY_ENV, CONFIG_PATH  # noqa: E402


class WorkflowError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def _now() -> str:
    return dt.datetime.now().astimezone().isoformat(timespec="seconds")


def _slug(value: str) -> str:
    cleaned = re.sub(r"[^\w\u4e00-\u9fff-]+", "-", value.strip()).strip("-")
    return cleaned[:24] or "user"


def _sanitize(name: str) -> str:
    cleaned = re.sub(r"[\x00-\x1f/\\]", "_", Path(name).name)
    return cleaned[:160] or "file"


def _atomic(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    handle, temp = tempfile.mkstemp(dir=str(path.parent), prefix=f".{path.name}.", suffix=".tmp")
    try:
        with os.fdopen(handle, "w", encoding="utf-8") as stream:
            stream.write(text)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temp, path)
    finally:
        if os.path.exists(temp):
            os.unlink(temp)


def _config() -> dict:
    try:
        value = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
        return value if isinstance(value, dict) else {}
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def _recognition() -> str:
    value = str(_config().get("recognition") or "cloud").strip().lower()
    return value if value in {"local", "cloud", "scheduler"} else "cloud"


def _model() -> str:
    value = str(_config().get("model") or "auto").strip()
    return value or "auto"


class _Lock:
    def __init__(self, app_dir: Path, name: str = ".lock") -> None:
        self.path = app_dir / name
        self.handle = None

    def __enter__(self):
        if fcntl is not None:
            self.handle = open(self.path, "a+", encoding="utf-8")  # noqa: SIM115
            fcntl.flock(self.handle.fileno(), fcntl.LOCK_EX)
        return self

    def __exit__(self, *_: object) -> None:
        if self.handle is not None:
            fcntl.flock(self.handle.fileno(), fcntl.LOCK_UN)
            self.handle.close()


def _apps(root: Path | None = None) -> list[Path]:
    root = root or ROOT
    if not root.is_dir():
        return []
    return sorted(
        (path for path in root.iterdir() if not path.name.startswith(".") and not path.is_symlink()
         and path.is_dir() and (path / "manifest.json").is_file()),
        key=lambda path: path.stat().st_mtime,
        reverse=True,
    )


def _ledger_lock() -> _Lock:
    CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    return _Lock(CONFIG_PATH.parent, "reimbursement-projects.lock")


def _ledger_roots() -> list[Path]:
    path = CONFIG_PATH.with_name("reimbursement-projects.json")
    current = str(ROOT.resolve())
    try:
        roots = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        roots = []
    except (OSError, ValueError) as error:
        raise WorkflowError("ledger-unavailable", "无法读取账户报销台账，请检查账户存储") from error
    if not isinstance(roots, list) or any(not isinstance(item, str) for item in roots):
        raise WorkflowError("ledger-unavailable", "账户报销台账格式有误")
    if current not in roots and ROOT.is_dir():
        roots.append(current)
        _atomic(path, json.dumps(roots, ensure_ascii=False) + "\n")
    return [Path(item) for item in roots if Path(item).is_absolute()]


def cmd_ledger(args) -> dict:
    with _ledger_lock():
        roots = _ledger_roots()
        results = []
        for root in roots:
            for report in _apps(root):
                try:
                    manifest = _load(report)
                except (OSError, ValueError):
                    continue
                results.append({
                    "id": manifest["id"], "project": str(root.parent),
                    "status": manifest.get("status"), "updated_at": manifest.get("updated_at"),
                    "exports": manifest.get("exports") or [],
                })
    return {"ok": True, "items": sorted(results, key=lambda item: item["updated_at"] or "", reverse=True)}


def _resolve_app(explicit: str | None) -> Path:
    if not explicit:
        raise WorkflowError("app-required", "请用 --app 指定本次报销编号；可先用 status 查看")
    app_dir = ROOT / explicit
    if (Path(explicit).name != explicit or explicit.startswith(".")
            or app_dir.resolve().parent != ROOT.resolve() or not (app_dir / "manifest.json").is_file()):
        raise WorkflowError("app-not-found", f"当前项目找不到报销申请：{explicit}")
    return app_dir


def _load(app_dir: Path) -> dict:
    return json.loads((app_dir / "manifest.json").read_text(encoding="utf-8"))


def _save(app_dir: Path, manifest: dict) -> None:
    manifest["updated_at"] = _now()
    _atomic(app_dir / "manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _money(value) -> str:
    try:
        amount = Decimal(str(value or "0").replace(",", ""))
        if amount.is_finite():
            return str(amount.quantize(Decimal("0.01")))
    except (InvalidOperation, ValueError) as exc:
        raise WorkflowError("invalid-amount", f"金额无效：{value!r}") from exc
    raise WorkflowError("invalid-amount", f"金额无效：{value!r}")


def _date(value) -> str:
    text = str(value or "").strip()
    for pattern in ("%Y-%m-%d", "%Y.%m.%d", "%Y/%m/%d", "%Y年%m月%d日"):
        try:
            date = dt.datetime.strptime(text, pattern).date()
            return f"{date.year}.{date.month}.{date.day}"
        except ValueError:
            continue
    raise WorkflowError("invalid-date", f"发票日期无效：{text}")


def _summary(fields: dict) -> str:
    item = re.sub(r"\*[^*\n]+\*", "", str(fields.get("item_name") or "")).strip()
    return re.sub(r"\s+", " ", item)[:80]


def _check_invoice_fields(fields: dict) -> None:
    """Reject self-inconsistent reads before they become a plausible-looking row.

    A wrong invoice number or an amount that does not sum up would silently
    produce a wrong document; failing here points the reader at the ticket
    instead of at a filled form.
    """
    missing = _missing_mandatory(fields)
    if missing:
        raise WorkflowError("missing-invoice-fields", f"发票缺少 {'、'.join(missing)}，请按票面补全")
    number = str(fields.get("invoice_number") or "").replace(" ", "")
    if number and not (number.isdigit() and len(number) in {8, 20}):
        raise WorkflowError(
            "invoice-number-invalid",
            f"发票号码位数不对：{number}（应为 8 位纸质票号或 20 位数电票号），请核对票面或重拍",
        )
    total = fields.get("total_with_tax")
    net = fields.get("amount")
    tax = fields.get("tax_amount")
    if all(value is not None and str(value).strip() for value in (total, net, tax)):
        difference = Decimal(_money(net)) + Decimal(_money(tax)) - Decimal(_money(total))
        if abs(difference) > Decimal("0.02"):
            raise WorkflowError(
                "amount-mismatch",
                f"金额不自洽：不含税 {net} + 税额 {tax} ≠ 价税合计 {total}，请核对票面",
            )


def _row(fields: dict, applicant: str) -> dict:
    _check_invoice_fields(fields)
    special = str(fields.get("invoice_type") or "").strip() in {"专用发票", "增值税专用发票"}
    amount = _money(fields.get("total_with_tax") or fields.get("amount"))
    return {
        "date": _date(fields.get("issue_date")),
        "applicant": applicant,
        "summary": _summary(fields),
        "amount": amount,
        "tax": _money(fields.get("tax_amount")) if special else "0.00",
        "subject": "",
        "project": "",
        **{key: fields[key] for key in POLICY_FIELDS if key in fields},
        "special_invoice": special,
        "is_red": bool(fields.get("is_red")) or amount.startswith("-"),
    }


def _recognise(path: Path) -> dict:
    origin = os.environ.get(f"{CAPABILITY_ENV}_URL")
    credential = os.environ.get(CAPABILITY_ENV)
    if not origin or not credential:
        raise WorkflowError("v-lens-unavailable", f"请在已登录 VOS 的 {APP_NAME} 会话中运行本地识别")
    if path.stat().st_size > 10 * 1024 * 1024:
        raise WorkflowError("invoice-too-large", "单个发票文件最大为 10 MiB")
    boundary = "----vh" + hashlib.sha256(os.urandom(16)).hexdigest()[:16]
    media = "application/pdf" if path.suffix.lower() == ".pdf" else "image/jpeg"
    body = b"".join(
        [
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{urllib.parse.quote(path.name)}\"\r\n"
            f"Content-Type: {media}\r\n\r\n".encode(),
            path.read_bytes(),
            f"\r\n--{boundary}\r\nContent-Disposition: form-data; name=\"model\"\r\n\r\n{_model()}\r\n".encode(),
            f"--{boundary}--\r\n".encode(),
        ]
    )
    request = urllib.request.Request(
        origin + ENDPOINT,
        data=body,
        method="POST",
        headers={
            "Authorization": "Bearer " + credential,
            "Content-Type": f"multipart/form-data; boundary={boundary}",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=180) as reply:
            status, payload = reply.status, reply.read()
    except urllib.error.HTTPError as error:
        with error:
            status, payload = error.code, error.read()
    except urllib.error.URLError as error:
        raise WorkflowError("v-lens-unavailable", "无法连接 V-Lens，请检查 VOS 会话和应用状态") from error
    try:
        data = json.loads(payload.decode("utf-8"))
    except json.JSONDecodeError as exc:
        raise WorkflowError("v-lens-invalid", f"V-Lens 返回了非 JSON 响应（HTTP {status}）") from exc
    if status != 200:
        raise WorkflowError("v-lens-failed", str(data.get("detail") or f"V-Lens HTTP {status}"))
    return data.get("invoice") or {}


MANDATORY_FIELDS: tuple[str, ...] = ("invoice_number", "issue_date", "total_with_tax")


def _missing_mandatory(fields: dict) -> list[str]:
    """Required fields this read did not produce."""
    return [name for name in MANDATORY_FIELDS if fields.get(name) is None or not str(fields[name]).strip()]


def _recognise_with_retry(path: Path) -> dict:
    """Recognise one invoice, retrying once when the header is unreadable.

    A local read sometimes drops the invoice number and date.  Writing the row
    anyway would fill the form with today's date, which is a wrong document
    rather than a failed one, so one retry is spent before reporting it.
    """
    fields = _recognise(path)
    missing = _missing_mandatory(fields)
    if not missing:
        return fields
    fields = _recognise(path)
    missing = _missing_mandatory(fields)
    if missing:
        raise WorkflowError(
            "v-lens-unrecognized",
            f"{path.name}：本地识别未取到 {'、'.join(missing)}，请确认票面清晰或改用云端识别",
        )
    return fields


def _pages(path: Path) -> int:
    if path.suffix.lower() != ".pdf":
        return 1
    try:
        result = subprocess.run(
            ["pdfinfo", str(path)], capture_output=True, text=True, timeout=10,
            check=True, env={**os.environ, "LC_ALL": "C"},
        )
        match = re.search(r"^Pages:\s+(\d+)$", result.stdout, re.MULTILINE)
        if match and int(match.group(1)) > 0:
            return int(match.group(1))
    except (OSError, subprocess.SubprocessError):
        pass
    raise WorkflowError("pdf-page-count-unavailable",
                        f"无法读取 {path.name} 的 PDF 页数，请核对后用 update --app <编号> --header pages=<总页数> 设置")


def cmd_init(args) -> dict:
    applicant = (args.applicant or "").strip()
    if not applicant:
        raise WorkflowError("missing-applicant", "缺少报销人")
    config = _config()
    department = (args.department or "").strip() or str(config.get("department") or "").strip()
    category = (args.category or "").strip() or str(config.get("category") or "").strip()
    pending = [key for key, value in (("department", department), ("category", category)) if not value]
    app_id = f"{dt.date.today():%Y%m%d}-{_slug(applicant)}-{hashlib.sha256(os.urandom(8)).hexdigest()[:6]}"
    app_dir = ROOT / app_id
    if app_dir.exists():
        raise WorkflowError("app-exists", f"报销申请已存在：{app_id}")
    (app_dir / "materials").mkdir(parents=True)
    (app_dir / "out").mkdir(parents=True)
    manifest = {
        "id": app_id,
        "created_at": _now(),
        "updated_at": _now(),
        "status": "collecting",
        "applicant": applicant,
        "department": (args.department or "").strip(),
        "category": (args.category or "").strip(),
        "materials": [],
        "form": {
            "department": department or None,
            "category": category or None,
            "pending": pending,
            "applicant": applicant,
            "filler": (args.filler or applicant).strip(),
            "fill_date": dt.date.today().isoformat(),
            "pages": None,
            "loan": "0.00",
            "rows": [],
        },
        "exports": [],
    }
    _save(app_dir, manifest)
    with _ledger_lock():
        _ledger_roots()
    return {
        "ok": True,
        "app": app_id,
        "recognition": _recognition(),
        "department": department or None,
        "category": category or None,
        "pending": pending,
    }


def _extract_embedded_fields(path: Path) -> dict:
    """Read the railway XML without extracting other PDF attachments."""
    if path.suffix.lower() != ".pdf" or not path.is_file():
        return {}
    try:
        listing = subprocess.run(
            ["pdfdetach", "-list", str(path.resolve())],
            capture_output=True, text=True, timeout=30, check=False,
        )
        match = re.search(r"^(\d+): rai_issuer_[^/\\\r\n]+\.xml$", listing.stdout, re.MULTILINE)
        if not match:
            return {}
        with tempfile.TemporaryDirectory(prefix="vos-reimbursement-rai-") as tmp:
            destination = Path(tmp) / "ticket.xml"
            result = subprocess.run(
                ["pdfdetach", "-save", match[1], "-o", str(destination), str(path.resolve())],
                capture_output=True, timeout=30, check=False,
            )
            if result.returncode or not destination.is_file() or destination.stat().st_size > 1024 * 1024:
                return {}
            xml = destination.read_text(encoding="utf-8")

        def rai(name: str) -> str:
            m = re.search(rf"<rai:{name}[^>]*>([^<]*)</rai:{name}>", xml)
            return m.group(1).strip() if m else ""

        number = rai("ElectronicInvoiceRailwayETicketNumber")
        if not number:
            return {}
        fare = rai("Fare") or rai("TotalAmount")
        departure, destination = rai("DepartureStation"), rai("DestinationStation")
        item = "、".join(part for part in (
            rai("TypeOfVoucher"),
            f"{departure}—{destination}" if departure and destination else "",
            f"{rai('TrainNumber')}次" if rai("TrainNumber") else "",
        ) if part)
        return {
            "invoice_number": number,
            "invoice_type": "普通发票",
            "issue_date": rai("DateOfIssue").replace("-", "."),
            "seller_name": "中国国家铁路集团有限公司",
            "item_name": item or rai("TypeOfVoucher"),
            "total_with_tax": fare,
            "amount": fare,
            "tax_amount": "0.00",
        }
    except (OSError, UnicodeError, subprocess.SubprocessError):
        return {}


def cmd_text(args) -> dict:
    """One-call PDF text-layer probe: agents parse clean text directly when it
    carries the invoice fields, instead of rendering and reading an image."""
    source = Path(args.file).expanduser().resolve()
    if not source.is_file():
        raise WorkflowError("file-not-found", f"找不到文件：{source}")
    if source.suffix.lower() != ".pdf":
        raise WorkflowError("not-pdf", "text 只用于 PDF；图片票直接 read_image")
    try:
        result = subprocess.run(["pdftotext", "-layout", str(source), "-"], capture_output=True, text=True, timeout=30, check=False)
    except FileNotFoundError as error:
        raise WorkflowError("pdftotext-missing", "容器里没有 pdftotext；可尝试读取 PDF 内嵌 XML 或渲染页面") from error
    text = (result.stdout or "").strip()
    return {"ok": True, "file": source.name, "chars": len(text), "text": text[:4000]}


def _scheduler_ocr(image: Path, model: str) -> dict:
    origin = os.environ.get(f"{CAPABILITY_ENV}_URL")
    credential = os.environ.get(CAPABILITY_ENV)
    if not origin or not credential:
        raise WorkflowError("scheduler-ocr-unavailable", f"请在已登录 VOS 的 {APP_NAME} 会话中调用 Scheduler OCR")
    supported = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"}
    media = supported.get(image.suffix.lower())
    if not media:
        raise WorkflowError("ocr-format-unsupported", "Scheduler OCR 支持 PDF、PNG、JPEG 和 WebP")
    if image.stat().st_size > 10 * 1024 * 1024:
        raise WorkflowError("ocr-image-too-large", "OCR 单张图片最大 10 MiB")
    boundary = "----vos-reimbursement-ocr-" + os.urandom(16).hex()
    body = b"".join([
        f'--{boundary}\r\nContent-Disposition: form-data; name="model"\r\n\r\n{model}\r\n'.encode(),
        f'--{boundary}\r\nContent-Disposition: form-data; name="image"; filename="page{image.suffix.lower()}"\r\n'
        f'Content-Type: {media}\r\n\r\n'.encode(),
        image.read_bytes(),
        f"\r\n--{boundary}--\r\n".encode(),
    ])
    request = urllib.request.Request(origin + "/v1/ocr", data=body, method="POST", headers={
        "Authorization": "Bearer " + credential,
        "Content-Type": f"multipart/form-data; boundary={boundary}",
    })
    try:
        with urllib.request.urlopen(request, timeout=300) as response:
            data = json.load(response)
            resolved = response.headers.get("X-VScheduler-Auto-Model")
            decision = response.headers.get("X-VScheduler-Auto-Decision-ID")
    except urllib.error.HTTPError as error:
        with error:
            status = error.code
        raise WorkflowError("scheduler-ocr-failed", f"Scheduler OCR 返回 HTTP {status}，请检查会话、模型权限和 OCR 候选") from error
    except (urllib.error.URLError, TimeoutError) as error:
        raise WorkflowError("scheduler-ocr-unavailable", "无法连接 Scheduler OCR 或请求超时") from error
    except (ValueError, UnicodeError) as error:
        raise WorkflowError("scheduler-ocr-invalid", "Scheduler OCR 返回的响应格式无效") from error
    if not isinstance(data, dict) or not isinstance(data.get("text"), str):
        raise WorkflowError("scheduler-ocr-invalid", "Scheduler OCR 响应缺少 text")
    return {"ok": True, "model": resolved or data.get("model"), "decision_id": decision, "text": data["text"]}


def cmd_ocr(args) -> dict:
    source = Path(args.file).expanduser().resolve()
    if not source.is_file():
        raise WorkflowError("file-not-found", f"找不到文件：{source}")
    model = (args.model or str(_config().get("scheduler_model") or "auto")).strip()
    if not model or len(model) > 256 or any(ord(char) < 32 for char in model):
        raise WorkflowError("invalid-ocr-model", "请填写 auto 或有效的 Scheduler OCR 模型 ID")
    if args.page < 1 or (source.suffix.lower() != ".pdf" and args.page != 1):
        raise WorkflowError("invalid-ocr-page", "PDF 页码从 1 开始，图片只接受第 1 页")
    if source.suffix.lower() != ".pdf":
        return _scheduler_ocr(source, model)
    with tempfile.TemporaryDirectory(prefix="vos-reimbursement-ocr-") as folder:
        prefix = Path(folder) / "page"
        image = prefix.with_suffix(".png")
        page = str(args.page)
        try:
            subprocess.run(
                ["pdftoppm", "-f", page, "-l", page, "-singlefile", "-scale-to", "2400", "-png", str(source), str(prefix)],
                capture_output=True, timeout=30, check=True,
            )
        except (OSError, subprocess.SubprocessError) as error:
            raise WorkflowError("ocr-render-failed", "PDF 页面渲染失败，请检查页码和文件是否可读") from error
        if not image.is_file():
            raise WorkflowError("ocr-render-failed", "未能渲染指定的 PDF 页面")
        return _scheduler_ocr(image, model)


def _check_cross_report_duplicate(app_dir: Path, sha: str, invoice_number: str | None) -> None:
    for other_app in (report for root in _ledger_roots() for report in _apps(root)):
        other = other_app / "manifest.json"
        if other_app.resolve() == app_dir.resolve():
            continue
        try:
            other_manifest = json.loads(other.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            continue
        for material in other_manifest.get("materials") or []:
            if material.get("sha256") == sha:
                raise WorkflowError(
                    "duplicate-in-other-app",
                    f"该文件已收进申请 {other.parent.name}（材料 {material.get('id')}）；需重开时请确认作废旧单",
                )
            if (invoice_number and material.get("kind") == "invoice"
                    and _electronic_invoice_number(material.get("fields") or {}) == invoice_number):
                raise WorkflowError(
                    "duplicate-in-other-app",
                    f"同一发票号已收进申请 {other_app.name}；换照片或 PDF 也只能登记一次",
                )


def _electronic_invoice_number(fields: dict) -> str | None:
    number = str(fields.get("invoice_number") or "").replace(" ", "")
    return number if re.fullmatch(r"[0-9]{20}", number) else None


def cmd_add(args) -> dict:
    source = Path(args.file).expanduser().resolve()
    if not source.is_file():
        raise WorkflowError("file-not-found", f"找不到文件：{source}")
    app_dir = _resolve_app(args.app)
    sha = _sha256(source)
    with _Lock(app_dir):
        manifest = _load(app_dir)
        for material in manifest["materials"]:
            if material["sha256"] == sha or (args.message_id and material.get("message_id") == args.message_id):
                return {"ok": True, "app": manifest["id"], "material": material["id"], "duplicate": True}
        # Attachments are stored as-is: no recognition, no field requirements.
        # 行程单、准驾证这类非发票走 --kind attachment，就不该被 OCR 拦下。
        if args.kind == "attachment":
            fields = {}
        elif args.fields_file or args.fields is not None:
            try:
                raw = Path(args.fields_file).read_text(encoding="utf-8") if args.fields_file else args.fields
                fields = json.loads(raw)
            except (OSError, ValueError) as error:
                raise WorkflowError("invalid-fields", "无法读取发票字段 JSON") from error
            if not isinstance(fields, dict):
                raise WorkflowError("invalid-fields", "发票字段 JSON 必须是对象")
        elif _recognition() == "local":
            # Railway e-tickets carry their own XBRL: exact fields in one
            # pdfdetach pass, before spending a V-Lens call that would miss
            # the header anyway.
            embedded = _extract_embedded_fields(source)
            if embedded and not _missing_mandatory(embedded):
                fields = embedded
            else:
                fields = _recognise_with_retry(source)
        elif _recognition() == "scheduler":
            raise WorkflowError("scheduler-fields-required", "先运行 ocr 或读取 PDF 文本，核对字段后用 --fields 入账")
        else:
            raise WorkflowError("cloud-fields-required", "当前是云端识别：先读图/取字段，把字段 JSON 用 --fields '<json>' 或 --fields-file <文件> 传入")
        row = _row(fields, manifest["form"]["applicant"]) if args.kind == "invoice" else None
        number = _electronic_invoice_number(fields)
        if number:
            for material in manifest["materials"]:
                if material.get("kind") == "invoice" and _electronic_invoice_number(material.get("fields") or {}) == number:
                    return {"ok": True, "app": manifest["id"], "material": material["id"], "duplicate": True}
        # Serialize admission across reports without holding a project lock during OCR.
        with _ledger_lock(), _Lock(ROOT):
            _check_cross_report_duplicate(app_dir, sha, number)
            material_id = f"m{len(manifest['materials']) + 1}"
            stored = app_dir / "materials" / f"{sha[:16]}_{_sanitize(source.name)}"
            shutil.copyfile(source, stored)
            material = {
                "id": material_id,
                "file": str(stored.relative_to(app_dir)),
                "sha256": sha,
                "message_id": args.message_id,
                "kind": args.kind,
                "fields": fields,
            }
            manifest["materials"].append(material)
            if row is not None:
                manifest["form"]["rows"].append(row)
            manifest["status"] = "needs_review"
            _save(app_dir, manifest)
            return {"ok": True, "app": manifest["id"], "material": material_id, "rows": len(manifest["form"]["rows"])}


def cmd_update(args) -> dict:
    app_dir = _resolve_app(args.app)
    with _Lock(app_dir):
        manifest = _load(app_dir)
        form = manifest["form"]
        for item in args.header or []:
            key, _, value = item.partition("=")
            if key not in {"department", "category", "applicant", "filler", "fill_date", "pages", "loan"}:
                raise WorkflowError("unknown-field", f"不支持的表头字段：{key}")
            form[key] = value or None
            if key in {"department", "category"} and value.strip():
                form["pending"] = [item for item in form.get("pending", []) if item != key]
        if args.field and not args.row:
            raise WorkflowError("row-required", "--field 要配合 --row 使用")
        if args.row and len(args.row) != 1:
            raise WorkflowError("multiple-rows", "每次 update 只接受一个 --row")
        if args.row:
            index = args.row[0] - 1
            if index < 0 or index >= len(form["rows"]):
                raise WorkflowError("row-out-of-range", f"没有第 {args.row[0]} 行")
            for item in args.field or []:
                key, _, value = item.partition("=")
                if key not in form["rows"][index] and key not in POLICY_FIELDS:
                    raise WorkflowError("unknown-field", f"不支持的明细字段：{key}")
                if key in {"special_invoice", "is_red"}:
                    if value.lower() not in {"true", "false"}:
                        raise WorkflowError("invalid-field-value", f"{key} 只能是 true 或 false")
                    form["rows"][index][key] = value.lower() == "true"
                else:
                    form["rows"][index][key] = value
        for raw in args.remove_row or []:
            index = raw - 1
            if index < 0 or index >= len(form["rows"]):
                raise WorkflowError("row-out-of-range", f"没有第 {raw} 行")
            del form["rows"][index]
        _save(app_dir, manifest)
        return {"ok": True, "app": manifest["id"], "form": form}


def cmd_list(args) -> dict:
    items = []
    for app_dir in _apps():
        manifest = _load(app_dir)
        items.append(
            {
                "id": manifest["id"],
                "status": manifest.get("status"),
                "applicant": manifest.get("applicant"),
                "category": manifest.get("category"),
                "rows": len(manifest["form"]["rows"]),
                "updated_at": manifest.get("updated_at"),
            }
        )
    return {"ok": True, "items": items}


def cmd_show(args) -> dict:
    return {"ok": True, "manifest": _load(_resolve_app(args.app))}


def _pack_report(app_dir: Path, output: Path, archive: Path, materials: list[dict]) -> None:
    originals = app_dir.resolve() / "materials"
    sources = []
    for index, material in enumerate(materials, 1):
        source = (app_dir / material["file"]).resolve()
        if not source.is_relative_to(originals) or not source.is_file():
            raise WorkflowError("package-material-missing", "有原件缺失或不在本报销单中，请补齐后重新出单")
        name = re.sub(r"^[0-9a-f]{16}_", "", source.name)
        sources.append((source, f"{index:02d}_{_sanitize(name)}"))
    handle, temp = tempfile.mkstemp(dir=archive.parent, prefix=f".{archive.name}.", suffix=".tmp")
    os.close(handle)
    try:
        with zipfile.ZipFile(temp, "w", compression=zipfile.ZIP_DEFLATED) as bundle:
            bundle.write(output, output.name)
            for source, name in sources:
                bundle.write(source, name)
        os.replace(temp, archive)
    finally:
        Path(temp).unlink(missing_ok=True)


def _policy_warnings(payload: dict) -> list[str]:
    rules = json.loads(POLICY_PATH.read_text(encoding="utf-8"))
    warnings = []
    limits = {}
    for index, row in enumerate(payload["rows"], 1):
        kind = row.get("policy_kind")
        if not kind:
            continue
        prefix = f"第 {index} 行"
        tier = row.get("policy_city_tier")
        group = row.get("policy_group")
        if not isinstance(kind, str) or any(value and not isinstance(value, str) for value in (tier, group)):
            warnings.append(f"{prefix}费用类型、城市档次或合并分组格式有误")
            continue
        rule = rules.get(kind)
        if not rule:
            warnings.append(f"{prefix}费用类型无法核验：{kind}")
            continue
        if row.get("subject") not in rule["subjects"]:
            warnings.append(f"{prefix}{rule['label']}建议科目：{'、'.join(rule['subjects'])}")
        if rule.get("categories") and payload["category"] not in rule["categories"]:
            warnings.append(f"{prefix}{rule['label']}建议类别：{'、'.join(rule['categories'])}")
        if "limit" not in rule and "limits" not in rule:
            continue
        limit = rule["limits"].get(tier) if "limits" in rule else rule["limit"]
        try:
            units = Decimal(str(row.get("policy_units", "")))
            if not units.is_finite() or units < 1 or units != units.to_integral_value():
                units = None
        except InvalidOperation:
            units = None
        if limit is None or units is None:
            warnings.append(f"{prefix}{rule['label']}缺少城市档次或{rule['unit']}数，暂无法校验限额")
            continue
        threshold = Decimal(limit) * units
        amount = Decimal(_money(row["amount"]))
        key = (kind, group) if group else (kind, index)
        entries = limits.setdefault(key, [])
        entries.append((index, rule["label"], tier, units, threshold, amount))
    for entries in limits.values():
        numbers = "、".join(str(entry[0]) for entry in entries)
        _, label, tier, units, threshold, _ = entries[0]
        if any(entry[2:4] != (tier, units) for entry in entries):
            warnings.append(f"第 {numbers} 行{label}的合并限额条件不一致，请核对人次和城市档次")
        elif sum(entry[5] for entry in entries) > threshold:
            warnings.append(f"第 {numbers} 行{label}合计超过参考限额 {threshold:.2f} 元，请核对审批要求")
    return warnings


def _form_payload(app_dir: Path, manifest: dict) -> dict:
    form = manifest["form"]
    if not form["rows"]:
        raise WorkflowError("no-rows", "还没有明细行")
    if not form.get("department"):
        raise WorkflowError("missing-department", "请先确认报销部门")
    if not form.get("category"):
        raise WorkflowError("missing-category", "还没有确认类别（init 时记在 pending 里，先向用户合并确认）")
    pages = form.get("pages") or sum(_pages(app_dir / material["file"]) for material in manifest["materials"])
    return {
        "department": form.get("department") or manifest.get("department") or "",
        "category": form.get("category") or "",
        "applicant": form.get("applicant") or manifest.get("applicant") or "",
        "filler": form.get("filler") or form.get("applicant") or "",
        "fill_date": form.get("fill_date") or dt.date.today().isoformat(),
        "pages": pages,
        "loan": form.get("loan") or "0.00",
        "rows": form["rows"],
    }


def cmd_fill(args) -> dict:
    app_dir = _resolve_app(args.app)
    with _Lock(app_dir):
        manifest = _load(app_dir)
        payload = _form_payload(app_dir, manifest)
        review = hashlib.sha256(json.dumps(
            [manifest["id"], payload, manifest["materials"], POLICY_PATH.read_text(encoding="utf-8")],
            ensure_ascii=False, sort_keys=True,
        ).encode()).hexdigest()
        warnings = _policy_warnings(payload)
        if getattr(args, "preview", False):
            with tempfile.TemporaryDirectory(prefix="reimbursement-preview-") as folder:
                input_file = Path(folder) / "input.json"
                input_file.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
                try:
                    receipt = fill_form.fill(input_file, input_file, TEMPLATE, check_only=True)
                except fill_form.FormError as error:
                    raise WorkflowError(error.code, error.message) from error
            receipt["warnings"].extend(warnings)
            return {"ok": True, "app": manifest["id"], "review": review, "receipt": receipt}
        if args.review != review:
            raise WorkflowError("review-required", "请用 preview 核对最新明细，用户确认后传入返回的 --review")
        input_path = app_dir / "input.json"
        _atomic(input_path, json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
        output = app_dir / "out" / f"{_sanitize(payload['applicant'])}_{_sanitize(payload['category'])}_{dt.date.today():%Y%m%d}_费用报销单.xlsx"
        package = getattr(args, "package", False)
        archive = output.with_name(f"{output.stem}_含原件.zip")
        stem, suffix = output.stem, output.suffix
        version = 2
        while output.exists() or (package and archive.exists()):
            output = app_dir / "out" / f"{stem}_v{version}{suffix}"
            archive = output.with_name(f"{output.stem}_含原件.zip")
            version += 1
        try:
            receipt = fill_form.fill(input_path, output, TEMPLATE)
        except fill_form.FormError as error:
            raise WorkflowError(error.code, error.message) from error
        receipt["warnings"].extend(warnings)
        manifest["status"] = "filled"
        record = {"path": str(output.relative_to(app_dir)), "created_at": _now(), "sha256": _sha256(output)}
        manifest["exports"].append(record)
        result = {"ok": True, "app": manifest["id"], "path": str(output), "receipt": receipt}
        if not package:
            _save(app_dir, manifest)
            return result
        try:
            _pack_report(app_dir, output, archive, manifest["materials"])
            record["zip_path"] = str(archive.relative_to(app_dir))
            _save(app_dir, manifest)
        except (OSError, WorkflowError) as error:
            output.unlink(missing_ok=True)
            archive.unlink(missing_ok=True)
            if isinstance(error, WorkflowError):
                raise
            raise WorkflowError("package-failed", "打包失败，请检查项目存储后重新出单") from error
        return {**result, "zip_path": str(archive)}


def cmd_config(args) -> dict:
    current = _config()
    if args.recognition:
        value = args.recognition.lower()
        if value not in {"local", "cloud", "scheduler"}:
            raise WorkflowError("invalid-recognition", "recognition 只能是 local、cloud 或 scheduler")
        current["recognition"] = value
    if args.model:
        current["model"] = args.model.strip() or "auto"
    if args.scheduler_model is not None:
        current["scheduler_model"] = args.scheduler_model.strip() or "auto"
    for key in ("department", "category"):
        value = getattr(args, key)
        if value is not None:
            current[key] = value.strip() or None
    if any(getattr(args, key) is not None for key in ("recognition", "model", "scheduler_model", "department", "category")):
        _atomic(CONFIG_PATH, json.dumps(current, ensure_ascii=False) + "\n")
    return {
        "ok": True,
        "recognition": _recognition(),
        "model": _model(),
        "scheduler_model": current.get("scheduler_model") or "auto",
        "department": current.get("department"),
        "category": current.get("category"),
        "path": str(CONFIG_PATH),
    }


def cmd_extract(args) -> dict:
    """One-call field extraction from an embedded official ticket XML."""
    fields = _extract_embedded_fields(Path(args.file).expanduser())
    if not fields:
        raise WorkflowError("no-embedded-xml", "PDF 没有内嵌 rai_issuer XML；可尝试渲染 PDF 页面或补录字段")
    return {"ok": True, "fields": fields}


def cmd_discard(args) -> dict:
    """Void one application: move it into ROOT/.archive so its tickets no
    longer block a fresh add, without destroying anything."""
    app_dir = _resolve_app(args.app)
    with _Lock(app_dir), _ledger_lock(), _Lock(ROOT):
        archive = ROOT / ".archive"
        archive.mkdir(exist_ok=True)
        target = archive / app_dir.name
        if target.exists():
            raise WorkflowError("archive-exists", f"归档里已有同名申请：{target}")
        shutil.move(str(app_dir), str(target))
        return {"ok": True, "discarded": app_dir.name, "archive": str(target)}


def _missing(form: dict) -> list[str]:
    """Fields ``fill`` would refuse, so one ``status`` call lists every question."""
    missing = []
    if not form.get("department"):
        missing.append("department")
    if not form.get("category"):
        missing.append("category")
    for number, row in enumerate(form.get("rows") or [], start=1):
        if not str(row.get("subject") or "").strip():
            missing.append(f"row-{number}-subject")
    return missing


def cmd_status(args) -> dict:
    """List project reports without selecting any of them."""
    config = _config()
    if ROOT.is_dir():
        with _ledger_lock():
            _ledger_roots()
    apps = []
    for app_dir in _apps():
        try:
            manifest = _load(app_dir)
        except (json.JSONDecodeError, OSError) as error:
            apps.append({"id": app_dir.name, "error": str(error)})
            continue
        form = manifest.get("form") or {}
        apps.append({
            "id": manifest["id"],
            "status": manifest.get("status"),
            "applicant": manifest.get("applicant"),
            "department": form.get("department") or manifest.get("department"),
            "category": form.get("category") or manifest.get("category"),
            "materials": len(manifest.get("materials") or []),
            "rows": len((manifest.get("form") or {}).get("rows") or []),
            "pending": form.get("pending") or [],
            "missing": _missing(form),
            "updated_at": manifest.get("updated_at"),
        })
    return {
        "ok": True,
        "config": config,
        "config_path": str(CONFIG_PATH),
        "recognition": _recognition(),
        "apps": apps,
    }


def cmd_subjects(args) -> dict:
    """The subject list the template validates against, for agents that must
    pick one without reading the workbook."""
    return {"ok": True, "subjects": fill_form.subjects(TEMPLATE)}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)

    config = sub.add_parser("config")
    config.add_argument("--recognition", choices=["local", "cloud", "scheduler"])
    config.add_argument("--model")
    config.add_argument("--scheduler-model", help="Scheduler OCR 模型 ID，默认 auto")
    config.add_argument("--department", help="默认报销部门；空字符串清除")
    config.add_argument("--category", help="默认类别；空字符串清除")
    config.set_defaults(handler=cmd_config)

    init = sub.add_parser("init")
    init.add_argument("--applicant", required=True)
    init.add_argument("--department")
    init.add_argument("--category")
    init.add_argument("--filler")
    init.set_defaults(handler=cmd_init)

    add = sub.add_parser("add")
    add.add_argument("file")
    add.add_argument("--app")
    add.add_argument("--fields-file")
    add.add_argument("--fields", help="字段 JSON 内联，免落盘")
    add.add_argument("--kind", default="invoice", choices=["invoice", "attachment"])
    add.add_argument("--message-id")
    add.set_defaults(handler=cmd_add)

    update = sub.add_parser("update")
    update.add_argument("--app")
    update.add_argument("--header", action="append")
    update.add_argument("--row", type=int, action="append")
    update.add_argument("--field", action="append")
    update.add_argument("--remove-row", type=int, action="append")
    update.set_defaults(handler=cmd_update)

    listing = sub.add_parser("list")
    listing.set_defaults(handler=cmd_list)

    ledger = sub.add_parser("ledger", help="查看当前 VOS 账户已登记项目的报销记录")
    ledger.set_defaults(handler=cmd_ledger)

    subjects = sub.add_parser("subjects", help="打印模板允许的报销科目清单")
    subjects.set_defaults(handler=cmd_subjects)

    text = sub.add_parser("text", help="只探测 PDF 文本层；读不到时由调用方按 SKILL.md 走内嵌 XML 或渲染")
    text.add_argument("file")
    text.set_defaults(handler=cmd_text)

    extract = sub.add_parser("extract", help="解包内嵌官方 XML（铁路电子客票）直接出字段")
    extract.add_argument("file")
    extract.set_defaults(handler=cmd_extract)

    ocr = sub.add_parser("ocr", help="用 V-Scheduler OCR 读取图片或 PDF 的指定页面")
    ocr.add_argument("file")
    ocr.add_argument("--model", help="覆盖本次请求的 Scheduler OCR 模型")
    ocr.add_argument("--page", type=int, default=1, help="PDF 页码，从 1 开始")
    ocr.set_defaults(handler=cmd_ocr)

    status = sub.add_parser("status", help="一条看全：识别配置 + 全部申请 + 待定项")
    status.set_defaults(handler=cmd_status)

    discard = sub.add_parser("discard", help="作废一笔申请：移入 .archive，票据不再拦截新单")
    discard.add_argument("--app")
    discard.set_defaults(handler=cmd_discard)

    show = sub.add_parser("show")
    show.add_argument("--app")
    show.set_defaults(handler=cmd_show)

    fill = sub.add_parser("fill")
    fill.add_argument("--app")
    fill.add_argument("--review", help="核对无误后使用 preview 返回的校验值")
    fill.add_argument("--package", action="store_true", help="同时生成包含报销表和本单原件的 ZIP")
    fill.set_defaults(handler=cmd_fill, preview=False)

    preview = sub.add_parser("preview", help="核验表格与制度提示，不生成文件")
    preview.add_argument("--app")
    preview.set_defaults(handler=cmd_fill, preview=True, package=False)

    args = parser.parse_args(argv)
    try:
        result = args.handler(args)
    except WorkflowError as error:
        print(json.dumps({"ok": False, "code": error.code, "errors": [error.message]}, ensure_ascii=False))
        return 2
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

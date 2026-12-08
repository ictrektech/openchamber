"""Read and register OpenChamber's platform images in the VOS release spreadsheet."""
import argparse
import json
import os
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.request import Request, urlopen

REPOSITORY = "swr.cn-southwest-2.myhuaweicloud.com/ictrek/openchamber"
COMPONENT = "openchamber"
SHEETS = {"amd": "AMD_with_cuda", "arm": "ARM_without_cuda"}
TABLE = "Htotsn3oahO1zxt73YMcaB1zn8e"
BASE = "https://open.feishu.cn/open-apis"


def request(path, *, token=None, data=None, method=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    body = json.dumps(data).encode() if data is not None else None
    with urlopen(Request(BASE + path, body, headers, method=method), timeout=30) as response:
        result = json.load(response)
    if result.get("code") != 0:
        raise SystemExit(f"Feishu operation failed (code {result.get('code')})")
    return result


def authenticate(write):
    override = os.environ.get("FEISHU_CONFIG_FILE")
    write_config = Path.home() / ".feishu.json"
    candidates = [write_config] if write else [Path.home() / ".feishu.components.json", write_config]
    for path in ([Path(override)] if override else candidates):
        if not path.is_file():
            continue
        values = json.loads(path.read_text())
        if values.get("feishu_app_id") and values.get("feishu_app_secret"):
            return request("/auth/v3/tenant_access_token/internal", data={
                "app_id": values["feishu_app_id"], "app_secret": values["feishu_app_secret"],
            })["tenant_access_token"]
    raise SystemExit("Feishu configuration missing feishu_app_id or feishu_app_secret")


def column_name(index):
    letters = ""
    while index:
        index, remainder = divmod(index - 1, 26)
        letters = chr(65 + remainder) + letters
    return letters


class Sheet:
    def __init__(self, token, title):
        self.token = token
        self.path = f"/sheets/v2/spreadsheets/{TABLE}"
        sheets = self.call(f"/sheets/v3/spreadsheets/{TABLE}/sheets/query")["data"]["sheets"]
        self.id = next((sheet["sheet_id"] for sheet in sheets if sheet["title"] == title), None)
        if self.id is None:
            raise SystemExit(f"Missing Feishu sheet {title}")

    def call(self, path, **kwargs):
        return request(path, token=self.token, **kwargs)

    def read(self, cells):
        result = self.call(f"{self.path}/values/{self.id}!{cells}")["data"]["valueRange"]
        return result.get("values") or []

    def write(self, cells, values, *, prepend=False):
        endpoint = "values_prepend" if prepend else "values"
        self.call(f"{self.path}/{endpoint}", method="POST" if prepend else "PUT", data={
            "valueRange": {"range": f"{self.id}!{cells}", "values": values},
        })

    def component_column(self, create=False):
        header = self.read("A1:ZZ1")[0]
        matches = [i for i, cell in enumerate(header, 1) if cell == COMPONENT]
        if len(matches) > 1:
            raise SystemExit("Duplicate OpenChamber columns in Feishu")
        if matches:
            return column_name(matches[0])
        if not create:
            raise SystemExit("OpenChamber column missing in Feishu")
        return column_name(max((i for i, cell in enumerate(header, 1) if cell), default=0) + 1)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("operation", choices=["read", "write"])
    parser.add_argument("target", choices=SHEETS)
    parser.add_argument("version")
    parser.add_argument("--sheet")
    args = parser.parse_args()
    if args.sheet and args.sheet != SHEETS[args.target]:
        parser.error(f"{args.target} requires sheet {SHEETS[args.target]}")
    if not re.fullmatch(r"\d+\.\d+\.\d+-vos\.(?:0[1-9]|[1-9]\d)", args.version):
        parser.error("Expected X.Y.Z-vos.01 through X.Y.Z-vos.99")
    writing = args.operation == "write"
    sheet = Sheet(authenticate(writing), SHEETS[args.target])
    column = sheet.component_column(create=writing)
    tagged_version = re.compile(rf"{args.target}_[0-9]{{8}}_{re.escape(args.version)}")
    if not writing:
        repository = sheet.read(f"{column}2:{column}2")
        if repository != [[REPOSITORY]]:
            raise SystemExit("OpenChamber image repository differs from the release configuration")
        for row in sheet.read(f"{column}4:{column}2000"):
            if row and isinstance(row[0], str) and tagged_version.fullmatch(row[0]):
                print(f"{REPOSITORY}:{row[0]}")
                return
        raise SystemExit(f"No Feishu image for {args.target} {args.version}")

    today = datetime.now(timezone(timedelta(hours=8))).strftime("%Y%m%d")
    tag = f"{args.target}_{today}_{args.version}"
    dates = sheet.read("A4:A2000")
    row = next((i for i, cell in enumerate(dates, 4) if cell and str(cell[0]) == today), None)
    if row is None:
        sheet.write("A4:A4", [[today]], prepend=True)
        row = 4
    sheet.write(f"{column}1:{column}2", [[COMPONENT], [REPOSITORY]])
    sheet.write(f"{column}{row}:{column}{row}", [[tag]])
    if sheet.read(f"{column}{row}:{column}{row}") != [[tag]]:
        raise SystemExit("Feishu tag readback differs from the published image")
    print(f"{REPOSITORY}:{tag}")


if __name__ == "__main__":
    main()

import html as htmllib
import http.cookiejar
import json
import os
import re
import sys
import urllib.request

BASE_URL = "https://iasj.mohesr.gov.iq"
CARD_RE = re.compile(
    r'/journals/journal/view/(\d+)"[^>]*>(.*?)</a>.*?fa-university[^>]*></i>\s*([^<]+)<',
    re.DOTALL,
)
PAGE_RE = re.compile(r"page=(\d+)")


def clean_text(raw: str) -> str:
    return " ".join(htmllib.unescape(raw or "").split())


def fetch_all_for_lang(lang: str) -> dict[str, str]:
    cj = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
    opener.addheaders = [("User-Agent", "Mozilla/5.0 (compatible; UOK-IASJ-Sync/1.0)")]

    opener.open(f"{BASE_URL}/journals/language/{lang}", timeout=30).read()

    items: dict[str, str] = {}
    page = 0
    max_page = 0

    while page <= max_page:
        url = f"{BASE_URL}/journals/journals?page={page}"
        body = opener.open(url, timeout=30).read().decode("utf-8", errors="ignore")

        found_pages = [int(p) for p in PAGE_RE.findall(body)]
        if found_pages:
            max_page = max(max_page, max(found_pages))

        for jid, title, inst in CARD_RE.findall(body):
            t = clean_text(title)
            inst_clean = clean_text(inst)
            full_label = f"{t} - {inst_clean}" if inst_clean else t
            items[str(jid)] = full_label

        page += 1
        if page > 200:
            break

    return items


def main() -> int:
    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    target_path = os.path.join(repo_root, "iasj_data.js")
    if not os.path.exists(target_path):
        print(f"ERROR: {target_path} not found", file=sys.stderr)
        return 1

    ar_map = fetch_all_for_lang("ar")
    en_map = fetch_all_for_lang("en")

    all_ids = sorted(set(ar_map.keys()) | set(en_map.keys()), key=lambda x: int(x))
    journals = []
    for jid in all_ids:
        ar_name = ar_map.get(jid) or en_map.get(jid) or ""
        en_name = en_map.get(jid) or ar_map.get(jid) or ""
        if ar_name:
            journals.append({"id": jid, "ar": ar_name, "en": en_name})

    # Safety guard: avoid overwriting valid data if the Ministry portal returns a partial/error page
    if len(journals) < 400:
        print(f"ABORT: Fetched only {len(journals)} journals (< 400). Keeping existing iasj_data.js.", file=sys.stderr)
        return 1

    journals.sort(key=lambda j: (j["en"].lower(), j["ar"]))

    with open(target_path, "r", encoding="utf-8") as f:
        existing = f.read()

    nl_idx = existing.find("\n")
    if nl_idx == -1:
        print("ERROR: Unexpected iasj_data.js structure", file=sys.stderr)
        return 1

    tail = existing[nl_idx:]
    new_first_line = "const IASJ_MASTER_JOURNALS = " + json.dumps(journals, ensure_ascii=False, separators=(",", ":")) + ";"
    updated = new_first_line + tail

    if updated == existing:
        print(f"No changes detected ({len(journals)} journals).")
        return 0

    with open(target_path, "w", encoding="utf-8") as f:
        f.write(updated)

    print(f"Updated iasj_data.js with {len(journals)} journals.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

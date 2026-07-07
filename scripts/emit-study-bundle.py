#!/usr/bin/env python3
"""OCR済み教材フォルダ（_index/manifest.json 一式）から、学習手帳アプリが読み込める
「教材バンドル」JSON（*.studybook.json）を1ファイルに書き出す、標準ライブラリのみのスクリプト。

使い方:
    python3 scripts/emit-study-bundle.py <book folder> [--with-images]

  <book folder>    _index/manifest.json を含む教材フォルダ（例: .../キャリア/スタンドフォード式人生デザイン講座）
  --with-images    OCRの読み取りが弱いページ（low_text: true）に限り、ページ画像を
                    base64 で images マップに埋め込む（ファイルが肥大化しないよう対象を絞る）

出力: <book folder>/<book name>.studybook.json
      book name は manifest.json の "pdf" フィールドから拡張子を除いたもの
      （無ければフォルダ名にフォールバック）。

バンドルの形式（他ツールと共有する契約。フィールド名・構造は変更しないこと）:
{
  "app": "study-planner",
  "kind": "material-bundle",
  "version": 1,
  "name": "<book name>",
  "pageCount": 150,
  "chapters": [],
  "pages": [
    {"pageNumber": 1, "text": "OCR本文", "lowText": false, "title": "...", "tags": ["..."]}
  ],
  "images": {"12": "<base64 jpeg, data部のみ>"}   # --with-images 指定時、low_text ページのみ
}
"""
from __future__ import annotations

import argparse
import base64
import json
import sys
from pathlib import Path

FRONTMATTER_DELIM = "---"


def strip_frontmatter(raw: str) -> str:
    """先頭の frontmatter（---\\n...\\n---\\n）を取り除いて本文だけを返す。"""
    if not raw.startswith(f"{FRONTMATTER_DELIM}\n"):
        return raw
    lines = raw.split("\n")
    for i in range(1, len(lines)):
        if lines[i] == FRONTMATTER_DELIM:
            body = "\n".join(lines[i + 1 :])
            return body.lstrip("\n")
    return raw


def load_manifest(index_dir: Path) -> dict:
    manifest_path = index_dir / "manifest.json"
    if not manifest_path.is_file():
        raise FileNotFoundError(
            f"_index/manifest.json が見つかりません: {manifest_path}\n"
            "先にOCRインデックス作成（build.py 等）を実行してください。"
        )
    with manifest_path.open(encoding="utf-8") as f:
        return json.load(f)


def read_page_text(index_dir: Path, record: dict) -> str:
    text_rel = record.get("text_file") or f"text/p{record.get('page', 0):03d}.md"
    text_path = index_dir / text_rel
    if not text_path.is_file():
        return ""
    raw = text_path.read_text(encoding="utf-8")
    return strip_frontmatter(raw)


def read_page_image_b64(index_dir: Path, record: dict) -> str | None:
    image_rel = record.get("image_file") or f"pages/p{record.get('page', 0):03d}.jpg"
    image_path = index_dir / image_rel
    if not image_path.is_file():
        return None
    return base64.b64encode(image_path.read_bytes()).decode("ascii")


def build_bundle(book_dir: Path, with_images: bool) -> tuple[dict, int]:
    index_dir = book_dir / "_index"
    manifest = load_manifest(index_dir)
    records = manifest.get("records", [])

    pages = []
    low_text_count = 0
    images: dict[str, str] = {}

    for record in records:
        is_low_text = record.get("low_text") is True
        if is_low_text:
            low_text_count += 1

        pages.append(
            {
                "pageNumber": record.get("page"),
                "text": read_page_text(index_dir, record),
                "lowText": is_low_text,
                "title": record.get("title"),
                "tags": record.get("tags"),
            }
        )

        if with_images and is_low_text:
            encoded = read_page_image_b64(index_dir, record)
            if encoded is not None:
                images[str(record.get("page"))] = encoded

    pdf_name = manifest.get("pdf")
    name = pdf_name[:-4] if isinstance(pdf_name, str) and pdf_name.lower().endswith(".pdf") else book_dir.name

    bundle: dict = {
        "app": "study-planner",
        "kind": "material-bundle",
        "version": 1,
        "name": name,
        "pageCount": manifest.get("pages"),
        "chapters": [],
        "pages": pages,
    }
    if with_images:
        bundle["images"] = images

    return bundle, low_text_count


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(
        description="OCR済み教材フォルダから学習手帳用の教材バンドルJSONを書き出す",
    )
    parser.add_argument("book_dir", help="_index/manifest.json を含む教材フォルダのパス")
    parser.add_argument(
        "--with-images",
        action="store_true",
        help="low_text なページのみ、画像をbase64で images マップに埋め込む",
    )
    args = parser.parse_args(argv)

    book_dir = Path(args.book_dir).expanduser().resolve()
    if not book_dir.is_dir():
        print(f"エラー: 教材フォルダが見つかりません: {book_dir}", file=sys.stderr)
        return 1

    try:
        bundle, low_text_count = build_bundle(book_dir, args.with_images)
    except FileNotFoundError as exc:
        print(f"エラー: {exc}", file=sys.stderr)
        return 1

    output_path = book_dir / f"{bundle['name']}.studybook.json"
    output_path.write_text(
        json.dumps(bundle, ensure_ascii=False, indent=None, separators=(",", ":")),
        encoding="utf-8",
    )

    size_bytes = output_path.stat().st_size
    size_kb = size_bytes / 1024
    print("教材バンドルを書き出しました")
    print(f"  ページ数     : {len(bundle['pages'])}")
    print(f"  low_text数   : {low_text_count}")
    print(f"  画像埋め込み : {'あり（low_textページのみ）' if args.with_images else 'なし'}")
    print(f"  出力先       : {output_path}")
    print(f"  サイズ       : {size_kb:.1f} KB")

    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

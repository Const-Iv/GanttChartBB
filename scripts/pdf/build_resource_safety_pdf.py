#!/usr/bin/env python3
"""Build the PM guide for safe resource import, deletion, and merge.

The layout helpers are a surgical adaptation of build_pm_cjm_pdf.py from
commit 0400a9bf7748d91f63cc1ef30cbf4294558cc8ae. The original helper lived in
tmp/ and was not committed, so this tracked script is the reproducible
cherry-pickable artifact.
"""

from __future__ import annotations

import argparse
import math
from pathlib import Path

from PIL import Image
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas


ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SHOTS = ROOT / "output" / "pm-resource-safety" / "screenshots"
DEFAULT_OUTPUT = ROOT / "output" / "pdf" / "bezopasnaya-rabota-s-sotrudnikami-pm-2026-08-04.pdf"

PAGE_W, PAGE_H = landscape(A4)
NAVY = HexColor("#172A4D")
TEXT = HexColor("#1F2937")
MUTED = HexColor("#657084")
YELLOW = HexColor("#FFC928")
YELLOW_PALE = HexColor("#FFF8D8")
BLUE = HexColor("#2E6BE6")
BLUE_PALE = HexColor("#EAF1FF")
GREEN = HexColor("#138A52")
GREEN_PALE = HexColor("#EAF8F0")
RED = HexColor("#C73737")
RED_PALE = HexColor("#FFF0F0")
LINE = HexColor("#D8DEE9")
SURFACE = HexColor("#F6F8FB")


def setup_fonts() -> None:
    candidates = [
        (
            Path("/System/Library/Fonts/Supplemental/Arial.ttf"),
            Path("/System/Library/Fonts/Supplemental/Arial Bold.ttf"),
        ),
        (
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
        ),
    ]
    for regular, bold in candidates:
        if regular.exists() and bold.exists():
            pdfmetrics.registerFont(TTFont("Guide-Regular", str(regular)))
            pdfmetrics.registerFont(TTFont("Guide-Bold", str(bold)))
            return
    raise FileNotFoundError("No supported Cyrillic font pair found.")


def wrap_lines(text: str, font: str, size: float, max_width: float) -> list[str]:
    words = text.split()
    lines: list[str] = []
    current = ""
    for word in words:
        candidate = word if not current else f"{current} {word}"
        if pdfmetrics.stringWidth(candidate, font, size) <= max_width:
            current = candidate
            continue
        if current:
            lines.append(current)
        current = word
    if current:
        lines.append(current)
    return lines


def draw_text(
    pdf: canvas.Canvas,
    text: str,
    x: float,
    y: float,
    width: float,
    *,
    size: float = 10,
    leading: float | None = None,
    color=TEXT,
    font: str = "Guide-Regular",
    max_lines: int | None = None,
) -> float:
    lines = wrap_lines(text, font, size, width)
    if max_lines is not None:
        lines = lines[:max_lines]
    step = leading or size * 1.35
    pdf.setFillColor(color)
    pdf.setFont(font, size)
    for line in lines:
        pdf.drawString(x, y, line)
        y -= step
    return y


def draw_header(pdf: canvas.Canvas, section: str, page: int) -> None:
    pdf.setFillColor(NAVY)
    pdf.rect(0, PAGE_H - 34, PAGE_W, 34, fill=1, stroke=0)
    pdf.setFillColor(white)
    pdf.setFont("Guide-Bold", 9)
    pdf.drawString(28, PAGE_H - 22, f"GANTTBB - {section.upper()}")
    pdf.setFont("Guide-Regular", 8)
    pdf.drawRightString(PAGE_W - 28, PAGE_H - 22, f"04.08.2026 - стр. {page}")


def draw_title(pdf: canvas.Canvas, title: str, subtitle: str) -> None:
    pdf.setFillColor(TEXT)
    pdf.setFont("Guide-Bold", 22)
    pdf.drawString(30, PAGE_H - 68, title)
    draw_text(pdf, subtitle, 31, PAGE_H - 88, PAGE_W - 62, size=10, color=MUTED)


def draw_card(
    pdf: canvas.Canvas,
    x: float,
    y: float,
    width: float,
    height: float,
    title: str,
    body: str,
    *,
    accent=YELLOW,
    fill=SURFACE,
    title_color=TEXT,
    body_color=MUTED,
) -> None:
    pdf.setFillColor(fill)
    pdf.setStrokeColor(LINE)
    pdf.roundRect(x, y, width, height, 8, fill=1, stroke=1)
    pdf.setFillColor(accent)
    pdf.roundRect(x, y, 6, height, 3, fill=1, stroke=0)
    pdf.setFillColor(title_color)
    pdf.setFont("Guide-Bold", 11)
    pdf.drawString(x + 17, y + height - 22, title)
    draw_text(pdf, body, x + 17, y + height - 41, width - 32, size=9.2, color=body_color)


def draw_bullet(
    pdf: canvas.Canvas,
    text: str,
    x: float,
    y: float,
    width: float,
    *,
    bullet_color=YELLOW,
    size: float = 10,
) -> float:
    pdf.setFillColor(bullet_color)
    pdf.circle(x + 4, y + 3, 2.4, fill=1, stroke=0)
    return draw_text(pdf, text, x + 14, y, width - 14, size=size)


def image_box(path: Path, box: tuple[float, float, float, float]) -> tuple[float, float, float, float, int, int]:
    x, y, width, height = box
    with Image.open(path) as image:
        source_w, source_h = image.size
    scale = min(width / source_w, height / source_h)
    draw_w, draw_h = source_w * scale, source_h * scale
    return x + (width - draw_w) / 2, y + (height - draw_h) / 2, draw_w, draw_h, source_w, source_h


def draw_screenshot(
    pdf: canvas.Canvas,
    path: Path,
    box: tuple[float, float, float, float],
    *,
    highlight: tuple[int, int, int, int] | None = None,
    highlight_color=YELLOW,
) -> None:
    x, y, width, height, source_w, source_h = image_box(path, box)
    pdf.setStrokeColor(LINE)
    pdf.roundRect(x - 2, y - 2, width + 4, height + 4, 4, fill=0, stroke=1)
    pdf.drawImage(ImageReader(str(path)), x, y, width, height, preserveAspectRatio=True, mask="auto")
    if highlight is None:
        return
    hx, hy, hw, hh = highlight
    px = x + hx / source_w * width
    py = y + (source_h - hy - hh) / source_h * height
    pw = hw / source_w * width
    ph = hh / source_h * height
    pdf.setStrokeColor(highlight_color)
    pdf.setLineWidth(2.3)
    pdf.roundRect(px, py, pw, ph, 4, fill=0, stroke=1)


def draw_arrow(pdf: canvas.Canvas, x1: float, y1: float, x2: float, y2: float, color=BLUE) -> None:
    pdf.setStrokeColor(color)
    pdf.setLineWidth(1.8)
    pdf.line(x1, y1, x2, y2)
    angle = math.atan2(y2 - y1, x2 - x1)
    head = 7
    left = (x2 - head * math.cos(angle - 0.45), y2 - head * math.sin(angle - 0.45))
    right = (x2 - head * math.cos(angle + 0.45), y2 - head * math.sin(angle + 0.45))
    path = pdf.beginPath()
    path.moveTo(x2, y2)
    path.lineTo(*left)
    path.lineTo(*right)
    path.close()
    pdf.setFillColor(color)
    pdf.drawPath(path, fill=1, stroke=0)


def page_cover(pdf: canvas.Canvas) -> None:
    pdf.setFillColor(NAVY)
    pdf.rect(0, 0, PAGE_W, PAGE_H, fill=1, stroke=0)
    pdf.setFillColor(YELLOW)
    pdf.roundRect(42, PAGE_H - 150, 88, 8, 4, fill=1, stroke=0)
    pdf.setFillColor(white)
    pdf.setFont("Guide-Bold", 30)
    pdf.drawString(42, PAGE_H - 205, "Безопасная работа с сотрудниками")
    pdf.setFont("Guide-Bold", 18)
    pdf.drawString(42, PAGE_H - 238, "Краткая инструкция для project manager")
    pdf.setFont("Guide-Regular", 11)
    pdf.setFillColor(HexColor("#C9D4E8"))
    pdf.drawString(42, PAGE_H - 270, "Реальный интерфейс MBA RUS - импорт, удаление и объединение")
    cover_body = HexColor("#C9D4E8")
    draw_card(pdf, 42, 95, 228, 130, "1. Импорт без мусора", "Выключенные решения не создают и не меняют карточки сотрудников.", accent=YELLOW, fill=HexColor("#253B61"), title_color=white, body_color=cover_body)
    draw_card(pdf, 290, 95, 228, 130, "2. Одна identity", "Порядок слов и транслитерация учитываются без автоматического объединения неоднозначных имён.", accent=BLUE, fill=HexColor("#253B61"), title_color=white, body_color=cover_body)
    draw_card(pdf, 538, 95, 260, 130, "3. Удаление с проверкой", "Пустая карточка удаляется только после серверного preflight. Связанные данные ведут к деактивации или merge.", accent=GREEN, fill=HexColor("#253B61"), title_color=white, body_color=cover_body)
    pdf.setFillColor(HexColor("#91A4C3"))
    pdf.setFont("Guide-Regular", 8)
    pdf.drawRightString(PAGE_W - 42, 32, "GanttBB - внутреннее методическое руководство")
    pdf.showPage()


def page_rules(pdf: canvas.Canvas) -> None:
    draw_header(pdf, "Что изменилось", 2)
    draw_title(pdf, "Четыре правила одной системы", "Preview, счётчики, история и применение используют один итоговый materialization plan.")
    draw_card(pdf, 30, 350, 370, 112, "Выключенная строка", "Если ни одно итоговое решение по строке не включено и не применимо, сотрудник не создаётся. Выключение теперь означает реальное исключение из результата.", accent=YELLOW, fill=YELLOW_PALE)
    draw_card(pdf, 430, 350, 380, 112, "ФИО в любом порядке", "«Гудзовский Игорь» и «Игорь Гудзовский» сравниваются по нормализованным токенам. Учитываются транслитерация и сохранённые aliases.", accent=BLUE, fill=BLUE_PALE)
    draw_card(pdf, 30, 210, 370, 112, "Пустая карточка", "Удаление доступно только при 0 задач, 0 факта и 0 выплат. Rate, load и calendar перечисляются как автоматически очищаемые записи.", accent=GREEN, fill=GREEN_PALE)
    draw_card(pdf, 430, 210, 380, 112, "Карточка со связями", "Hard delete блокируется. PM видит связи, может деактивировать сотрудника или объединить его с основной карточкой без потери истории.", accent=RED, fill=RED_PALE)
    draw_card(pdf, 30, 92, 780, 82, "Главный принцип", "Не решайте дубликаты ручным удалением из SQLite. Сначала серверная проверка, затем только разрешённое действие в Каталоге. Неоднозначное совпадение остаётся на ручной выбор PM.", accent=NAVY)
    pdf.showPage()


def page_catalog(pdf: canvas.Canvas, shots: Path) -> None:
    draw_header(pdf, "Каталог команды", 3)
    draw_title(pdf, "Сначала определите тип карточки", "На реальном MBA RUS есть основная русская карточка и импортированные латинские варианты.")
    draw_screenshot(pdf, shots / "00a-primary-card.png", (30, 285, 375, 205), highlight=(120, 145, 650, 50))
    draw_screenshot(pdf, shots / "00b-extra-cards.png", (435, 285, 375, 205), highlight=(120, 230, 650, 225))
    draw_arrow(pdf, 390, 388, 445, 388, BLUE)
    draw_card(pdf, 30, 170, 375, 84, "Основная карточка", "«Гудзовский Игорь» хранит рабочую ставку и должна остаться основной identity.", accent=GREEN, fill=GREEN_PALE)
    draw_card(pdf, 435, 170, 375, 84, "Кандидаты на проверку", "Andrey Salkov пустой. Igor Gudzovkiy содержит факт и назначения, поэтому его нельзя удалять.", accent=YELLOW, fill=YELLOW_PALE)
    y = 125
    for text in [
        "Откройте Каталог -> Команда и найдите подозрительную карточку.",
        "Не ориентируйтесь только на нулевую ставку: проверяются задачи, факт и выплаты.",
        "Нажмите «Удалить» только чтобы открыть preflight. Само удаление происходит отдельной кнопкой в диалоге.",
    ]:
        y = draw_bullet(pdf, text, 30, y, 780, size=9.4) - 4
    pdf.showPage()


def page_safe_delete(pdf: canvas.Canvas, shots: Path) -> None:
    draw_header(pdf, "Пустая карточка", 4)
    draw_title(pdf, "Зелёный статус: можно удалить", "Пример Andrey Salkov. Сервер подтвердил отсутствие бизнес-связей.")
    draw_screenshot(pdf, shots / "01-safe-delete-andrey.png", (30, 205, 555, 285), highlight=(398, 294, 485, 139), highlight_color=GREEN)
    draw_card(pdf, 610, 385, 200, 105, "Что проверить", "0 задач, 0:00 факта и 0 выплат. Только такой результат разрешает hard delete.", accent=GREEN, fill=GREEN_PALE)
    draw_card(pdf, 610, 255, 200, 105, "Что очистится", "В примере: 1 ставка, 1 запись загрузки и 1 календарь. Это не бизнес-история.", accent=BLUE, fill=BLUE_PALE)
    draw_arrow(pdf, 625, 372, 475, 350, GREEN)
    draw_card(pdf, 30, 92, 780, 78, "Перед финальным нажатием", "Сверьте имя ещё раз. После нажатия красной кнопки сервер повторяет preflight; если за это время появилась связь, удаление будет заблокировано.", accent=RED, fill=RED_PALE)
    pdf.showPage()


def page_merge(pdf: canvas.Canvas, shots: Path) -> None:
    draw_header(pdf, "Связанный дубликат", 5)
    draw_title(pdf, "Красный статус: удаление запрещено", "Пример Igor Gudzovkiy. Связанные данные сохраняются через merge в русскую карточку.")
    draw_screenshot(pdf, shots / "02-blocked-delete-merge-igor.png", (30, 195, 555, 300), highlight=(398, 174, 484, 368), highlight_color=RED)
    draw_card(pdf, 610, 390, 200, 102, "Почему блокируется", "7 задач, 5:30 факта и назначения. Hard delete уничтожил бы происхождение данных.", accent=RED, fill=RED_PALE)
    draw_card(pdf, 610, 265, 200, 102, "Куда объединять", "Основная карточка: «Гудзовский Игорь». Alias «Igor Gudzovkiy» сохраняется для будущих импортов.", accent=GREEN, fill=GREEN_PALE)
    draw_card(pdf, 610, 140, 200, 102, "Что переносится", "Задачи, assignments, actual и provenance. Выплаты основной карточки сохраняются.", accent=BLUE, fill=BLUE_PALE)
    draw_card(pdf, 30, 70, 780, 54, "Если не готовы объединять", "Выберите «Деактивировать». Карточка останется в истории, но исчезнет из активной команды.", accent=YELLOW, fill=YELLOW_PALE)
    pdf.showPage()


def page_checklist(pdf: canvas.Canvas) -> None:
    draw_header(pdf, "Короткий регламент", 6)
    draw_title(pdf, "Как действовать project manager", "Один и тот же порядок подходит для пустых карточек и связанных дублей.")
    steps = [
        ("1", "Найдите карточку", "Каталог -> Команда. Сверьте ФИО, TD ник, ставку и видимый факт."),
        ("2", "Откройте preflight", "Нажмите «Удалить». Это ещё не удаление, а серверная проверка связей."),
        ("3", "Прочитайте статус", "Зелёный - можно удалить. Красный - только деактивация или объединение."),
        ("4", "Проверьте основную identity", "Для merge явно выберите основную карточку. Для Игоря - «Гудзовский Игорь»."),
        ("5", "Подтвердите действие", "Сервер повторит проверку и защитит от изменений, появившихся после открытия диалога."),
    ]
    y = 430
    for number, title, body in steps:
        pdf.setFillColor(NAVY)
        pdf.circle(58, y + 7, 17, fill=1, stroke=0)
        pdf.setFillColor(white)
        pdf.setFont("Guide-Bold", 12)
        pdf.drawCentredString(58, y + 3, number)
        pdf.setFillColor(TEXT)
        pdf.setFont("Guide-Bold", 11)
        pdf.drawString(88, y + 14, title)
        draw_text(pdf, body, 88, y - 4, 700, size=9.4, color=MUTED)
        y -= 72
    draw_card(pdf, 30, 55, 780, 66, "Чего не делать", "Не удаляйте сотрудников напрямую из production SQLite. Не объединяйте неоднозначные имена автоматически. Не включайте строку импорта, если она не должна материализоваться.", accent=RED, fill=RED_PALE)
    pdf.showPage()


def build_pdf(shots: Path, output: Path) -> None:
    required = [
        "00a-primary-card.png",
        "00b-extra-cards.png",
        "01-safe-delete-andrey.png",
        "02-blocked-delete-merge-igor.png",
    ]
    missing = [name for name in required if not (shots / name).is_file()]
    if missing:
        raise FileNotFoundError(f"Missing screenshots: {', '.join(missing)}")

    output.parent.mkdir(parents=True, exist_ok=True)
    setup_fonts()
    pdf = canvas.Canvas(str(output), pagesize=landscape(A4), pageCompression=1)
    pdf.setTitle("Безопасная работа с сотрудниками - инструкция для project manager")
    pdf.setAuthor("GanttBB")
    page_cover(pdf)
    page_rules(pdf)
    page_catalog(pdf, shots)
    page_safe_delete(pdf, shots)
    page_merge(pdf, shots)
    page_checklist(pdf)
    pdf.save()


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--screenshots", type=Path, default=DEFAULT_SHOTS)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    return parser.parse_args()


if __name__ == "__main__":
    arguments = parse_args()
    build_pdf(arguments.screenshots.resolve(), arguments.output.resolve())
    print(arguments.output.resolve())

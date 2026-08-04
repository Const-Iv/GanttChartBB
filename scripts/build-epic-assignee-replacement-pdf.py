#!/usr/bin/env python3
"""Build the PM guide for epic assignee replacement from real UI screenshots."""

from pathlib import Path

from PIL import Image
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas


ROOT = Path(__file__).resolve().parents[1]
SHOTS = ROOT / "output" / "playwright" / "epic-assignee-replacement-pdf"
TMP = ROOT / "tmp" / "pdfs" / "epic-assignee-replacement"
OUT = ROOT / "output" / "pdf"
PDF_PATH = OUT / "obnovlenie-funktsionala-zamena-sotrudnika-po-epiku-26.08.04.pdf"
LOGO = ROOT / "public" / "logo-bb.png"

PAGE_W, PAGE_H = landscape(A4)
BLACK = HexColor("#171717")
INK = HexColor("#202124")
MUTED = HexColor("#667085")
YELLOW = HexColor("#F5C400")
YELLOW_PALE = HexColor("#FFF7D1")
GREEN = HexColor("#0F8A4B")
GREEN_PALE = HexColor("#EAF9F0")
BLUE = HexColor("#334E75")
BLUE_PALE = HexColor("#EEF3F9")
AMBER = HexColor("#B85C00")
AMBER_PALE = HexColor("#FFF5DF")
RED = HexColor("#B42318")
RED_PALE = HexColor("#FFF0EE")
LINE = HexColor("#D7DCE2")
SURFACE = HexColor("#F7F8FA")


def setup_fonts():
    pdfmetrics.registerFont(
        TTFont("Arial", "/System/Library/Fonts/Supplemental/Arial.ttf")
    )
    pdfmetrics.registerFont(
        TTFont("Arial-Bold", "/System/Library/Fonts/Supplemental/Arial Bold.ttf")
    )


def wrap_lines(value, font, size, max_width):
    lines = []
    current = ""
    for word in value.split():
        candidate = word if not current else f"{current} {word}"
        if pdfmetrics.stringWidth(candidate, font, size) <= max_width:
            current = candidate
        else:
            if current:
                lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def draw_text(
    pdf,
    value,
    x,
    y,
    width,
    size=9.5,
    leading=None,
    color=INK,
    font="Arial",
    max_lines=None,
):
    leading = leading or size * 1.38
    lines = wrap_lines(value, font, size, width)
    if max_lines is not None:
        lines = lines[:max_lines]
    pdf.setFillColor(color)
    pdf.setFont(font, size)
    for line in lines:
        pdf.drawString(x, y, line)
        y -= leading
    return y


def draw_bullet(pdf, value, x, y, width, color=INK, bullet_color=YELLOW):
    pdf.setFillColor(bullet_color)
    pdf.circle(x + 4, y + 3, 2.4, fill=1, stroke=0)
    return draw_text(pdf, value, x + 14, y, width - 14, color=color)


def draw_card(
    pdf,
    x,
    y,
    width,
    height,
    heading,
    body,
    accent=YELLOW,
    fill=SURFACE,
    heading_color=INK,
    body_color=MUTED,
):
    pdf.setFillColor(fill)
    pdf.setStrokeColor(LINE)
    pdf.roundRect(x, y, width, height, 8, fill=1, stroke=1)
    pdf.setFillColor(accent)
    pdf.roundRect(x, y, 6, height, 3, fill=1, stroke=0)
    pdf.setFillColor(heading_color)
    pdf.setFont("Arial-Bold", 10.5)
    pdf.drawString(x + 17, y + height - 21, heading)
    draw_text(
        pdf,
        body,
        x + 17,
        y + height - 39,
        width - 31,
        size=8.8,
        color=body_color,
    )


def page_base(pdf, section, page_number):
    pdf.setFillColor(white)
    pdf.rect(0, 0, PAGE_W, PAGE_H, fill=1, stroke=0)
    pdf.setFillColor(BLACK)
    pdf.rect(0, PAGE_H - 36, PAGE_W, 36, fill=1, stroke=0)
    if LOGO.exists():
        pdf.drawImage(
            ImageReader(str(LOGO)),
            26,
            PAGE_H - 31,
            width=47,
            height=23,
            preserveAspectRatio=True,
            mask="auto",
        )
    pdf.setFillColor(white)
    pdf.setFont("Arial-Bold", 8.5)
    pdf.drawString(84, PAGE_H - 23, f"GanttBB - {section}")
    pdf.setFont("Arial", 8)
    pdf.drawRightString(PAGE_W - 28, PAGE_H - 23, f"26.08.04 - стр. {page_number}")
    pdf.setFillColor(MUTED)
    pdf.setFont("Arial", 7.5)
    pdf.drawString(28, 18, "Реальный интерфейс GanttBB, изолированные демонстрационные данные")


def page_title(pdf, heading, subtitle):
    pdf.setFillColor(INK)
    pdf.setFont("Arial-Bold", 21)
    pdf.drawString(29, PAGE_H - 71, heading)
    draw_text(pdf, subtitle, 30, PAGE_H - 91, PAGE_W - 60, size=9.3, color=MUTED)


def crop_image(source_name, crop_box, target_name):
    TMP.mkdir(parents=True, exist_ok=True)
    target = TMP / target_name
    with Image.open(SHOTS / source_name) as image:
        image.crop(crop_box).save(target, "PNG")
    return target


def draw_image(pdf, image_path, box):
    x, y, width, height = box
    with Image.open(image_path) as image:
        image_width, image_height = image.size
    scale = min(width / image_width, height / image_height)
    rendered_width = image_width * scale
    rendered_height = image_height * scale
    rendered_x = x + (width - rendered_width) / 2
    rendered_y = y + (height - rendered_height) / 2
    pdf.setStrokeColor(LINE)
    pdf.roundRect(
        rendered_x - 2,
        rendered_y - 2,
        rendered_width + 4,
        rendered_height + 4,
        5,
        fill=0,
        stroke=1,
    )
    pdf.drawImage(
        ImageReader(str(image_path)),
        rendered_x,
        rendered_y,
        rendered_width,
        rendered_height,
        preserveAspectRatio=True,
        mask="auto",
    )
    return rendered_x, rendered_y, rendered_width, rendered_height


def draw_number(pdf, number, x, y, color=YELLOW):
    pdf.setFillColor(color)
    pdf.circle(x, y, 10, fill=1, stroke=0)
    pdf.setFillColor(BLACK if color == YELLOW else white)
    pdf.setFont("Arial-Bold", 9)
    pdf.drawCentredString(x, y - 3, str(number))


def draw_step(pdf, number, heading, body, x, y, width, color=YELLOW):
    draw_number(pdf, number, x + 10, y + 3, color=color)
    pdf.setFillColor(INK)
    pdf.setFont("Arial-Bold", 10)
    pdf.drawString(x + 28, y + 6, heading)
    return draw_text(pdf, body, x + 28, y - 10, width - 28, size=8.7, color=MUTED)


def cover_page(pdf):
    pdf.setFillColor(BLACK)
    pdf.rect(0, 0, PAGE_W, PAGE_H, fill=1, stroke=0)
    if LOGO.exists():
        pdf.drawImage(
            ImageReader(str(LOGO)),
            42,
            PAGE_H - 82,
            width=88,
            height=43,
            preserveAspectRatio=True,
            mask="auto",
        )
    pdf.setFillColor(YELLOW)
    pdf.roundRect(42, PAGE_H - 135, 92, 7, 3, fill=1, stroke=0)
    pdf.setFillColor(white)
    pdf.setFont("Arial-Bold", 29)
    pdf.drawString(42, PAGE_H - 192, "Замена сотрудника по эпику")
    pdf.setFont("Arial-Bold", 17)
    pdf.drawString(42, PAGE_H - 224, "Инструкция для project manager")
    draw_text(
        pdf,
        "Как безопасно переназначить будущую работу, увидеть исключения до применения и немедленно отменить ошибочную замену.",
        42,
        PAGE_H - 255,
        650,
        size=11,
        color=HexColor("#D1D5DB"),
    )

    draw_card(
        pdf,
        42,
        105,
        232,
        126,
        "1. Один выбранный эпик",
        "Операция запускается из его блока «Действия» и не распространяется на другие эпики или проекты.",
        accent=YELLOW,
        fill=HexColor("#292929"),
        heading_color=white,
        body_color=HexColor("#D1D5DB"),
    )
    draw_card(
        pdf,
        294,
        105,
        232,
        126,
        "2. Сначала проверка",
        "До подтверждения видны изменяемые, пропущенные и конфликтные задачи с точными причинами.",
        accent=GREEN,
        fill=HexColor("#292929"),
        heading_color=white,
        body_color=HexColor("#D1D5DB"),
    )
    draw_card(
        pdf,
        546,
        105,
        252,
        126,
        "3. История защищена",
        "Завершённые назначения и фактические данные не переносятся. Результат можно сразу отменить.",
        accent=HexColor("#FF8A00"),
        fill=HexColor("#292929"),
        heading_color=white,
        body_color=HexColor("#D1D5DB"),
    )
    pdf.setFillColor(HexColor("#9CA3AF"))
    pdf.setFont("Arial", 8)
    pdf.drawRightString(PAGE_W - 42, 32, "Обновление функционала - 26.08.04")
    pdf.showPage()


def start_page(pdf, drawer_crop):
    page_base(pdf, "Старт операции", 2)
    page_title(
        pdf,
        "1. Откройте действие в нужном эпику",
        "Выберите корневой эпик. Действие находится рядом с дублированием и всегда сначала открывает предварительную проверку.",
    )
    draw_image(pdf, drawer_crop, (28, 55, 430, 430))
    draw_step(pdf, 1, "Проверьте название эпика", "Операция затронет только его конечные задачи.", 482, 420, 315)
    draw_step(pdf, 2, "Найдите блок «Действия»", "Нажмите «Заменить сотрудника...».", 482, 347, 315)
    draw_step(pdf, 3, "Не бойтесь открыть окно", "До кнопки подтверждения проект не изменяется.", 482, 274, 315)
    draw_card(
        pdf,
        482,
        105,
        315,
        92,
        "Когда применять",
        "Отпуск, кадровая замена, смена ответственности или перераспределение оставшейся работы внутри конкретного эпика.",
        accent=YELLOW,
        fill=YELLOW_PALE,
    )
    pdf.showPage()


def preview_page(pdf, preview_crop):
    page_base(pdf, "Проверка до применения", 3)
    page_title(
        pdf,
        "2. Выберите сотрудников и проверьте охват",
        "Исходный сотрудник берётся из реальных назначений эпика. Новый выбирается среди активных сотрудников и должен отличаться от исходного.",
    )
    draw_image(pdf, preview_crop, (28, 59, 510, 410))
    draw_card(
        pdf,
        560,
        350,
        237,
        95,
        "Будет изменено",
        "Незавершённая задача с плановым назначением без фактических данных.",
        accent=GREEN,
        fill=GREEN_PALE,
    )
    draw_card(
        pdf,
        560,
        236,
        237,
        95,
        "Пропущено",
        "Завершённая задача или назначение с фактическими данными, включая историю Time Doctor.",
        accent=BLUE,
        fill=BLUE_PALE,
    )
    draw_card(
        pdf,
        560,
        122,
        237,
        95,
        "Конфликт",
        "Новый сотрудник уже назначен либо обнаружены дублирующиеся назначения. Автоматического объединения нет.",
        accent=AMBER,
        fill=AMBER_PALE,
    )
    draw_text(
        pdf,
        "Пример на экране: из 4 задач сотрудника изменится 1, две сохранят историю, одна пропущена из-за конфликта.",
        560,
        92,
        237,
        size=8.6,
        color=MUTED,
    )
    pdf.showPage()


def apply_page(pdf, result_crop):
    page_base(pdf, "Результат", 4)
    page_title(
        pdf,
        "3. Подтвердите только понятный результат проверки",
        "Кнопка формулирует точный объём: «Заменить в N из M задач». После применения окно не закрывается автоматически.",
    )
    draw_image(pdf, result_crop, (28, 68, 520, 400))
    draw_step(pdf, 1, "Меняется выбранное назначение", "Его плановая доля сохраняется.", 570, 413, 227, color=GREEN)
    draw_step(pdf, 2, "Остальные исполнители остаются", "Другие назначения задачи не теряются.", 570, 333, 227, color=GREEN)
    draw_step(pdf, 3, "Факт и завершённые задачи защищены", "История остаётся у исходного сотрудника.", 570, 253, 227, color=GREEN)
    draw_card(
        pdf,
        570,
        105,
        227,
        92,
        "После применения",
        "Проверьте итоговые счётчики и список причин. Затем либо закройте окно, либо сразу отмените замену.",
        accent=YELLOW,
        fill=YELLOW_PALE,
    )
    pdf.showPage()


def undo_page(pdf, undo_crop):
    page_base(pdf, "Отмена", 5)
    page_title(
        pdf,
        "4. Отмените ошибочную замену сразу",
        "Отмена восстанавливает точные назначения и плановые доли затронутых задач, не откатывая посторонние изменения проекта.",
    )
    draw_image(pdf, undo_crop, (28, 76, 520, 392))
    draw_step(pdf, 1, "Нажмите «Отменить замену»", "Кнопка доступна в результате последней операции.", 570, 410, 227, color=BLUE)
    draw_step(pdf, 2, "Дождитесь подтверждения", "Статус «Замена отменена» означает, что исходные назначения восстановлены.", 570, 326, 227, color=BLUE)
    draw_step(pdf, 3, "При новых изменениях отмена блокируется", "Если затронутые назначения уже изменились, продукт не перезапишет новые данные.", 570, 242, 227, color=AMBER)
    draw_card(
        pdf,
        570,
        104,
        227,
        91,
        "Граница первой версии",
        "Это немедленная отмена в открытом окне, а не постоянный журнал операций и не произвольный откат истории.",
        accent=AMBER,
        fill=AMBER_PALE,
    )
    pdf.showPage()


def narrow_page(pdf, narrow_shot):
    page_base(pdf, "Узкое окно", 6)
    page_title(
        pdf,
        "5. Проверка остаётся доступной на 390 px",
        "В узком окне сохраняются оба выбора, три счётчика, причины и явное подтверждение. Горизонтальной прокрутки страницы нет.",
    )
    draw_image(pdf, narrow_shot, (55, 58, 270, 426))
    draw_card(
        pdf,
        370,
        344,
        400,
        103,
        "Что не теряется",
        "Название эпика, оба сотрудника, счётчики, список задач и точная формулировка подтверждения остаются видимыми и читаемыми.",
        accent=GREEN,
        fill=GREEN_PALE,
    )
    draw_card(
        pdf,
        370,
        218,
        400,
        103,
        "Что проверено",
        "Окно браузера 390 x 844, горизонтальной прокрутки нет, основная кнопка не ниже 44 px, управление с клавиатуры работает, ошибок на странице нет.",
        accent=BLUE,
        fill=BLUE_PALE,
    )
    draw_card(
        pdf,
        370,
        92,
        400,
        103,
        "Источник изображения",
        "Скриншот сделан в текущей ветке GanttBB на изолированной копии данных. Это рабочий интерфейс, а не макет.",
        accent=YELLOW,
        fill=YELLOW_PALE,
    )
    pdf.showPage()


def checklist_page(pdf):
    page_base(pdf, "Краткая памятка", 7)
    page_title(
        pdf,
        "Памятка project manager",
        "Безопасная последовательность для каждой массовой замены сотрудника.",
    )

    left_x, right_x = 42, 430
    pdf.setFillColor(INK)
    pdf.setFont("Arial-Bold", 13)
    pdf.drawString(left_x, 435, "Перед подтверждением")
    y = 406
    for item in [
        "Убедитесь, что открыт правильный корневой эпик.",
        "Проверьте исходного и нового сотрудника.",
        "Сверьте все три счётчика и N из M.",
        "Раскройте список задач и прочитайте причины.",
        "Если исключение неожиданно, закройте окно и проверьте задачу вручную.",
    ]:
        y = draw_bullet(pdf, item, left_x, y, 330)
        y -= 10

    pdf.setFont("Arial-Bold", 13)
    pdf.setFillColor(INK)
    pdf.drawString(right_x, 435, "После подтверждения")
    y = 406
    for item in [
        "Проверьте точный итог и список пропусков.",
        "Убедитесь, что завершённые задачи и факт остались у исходного сотрудника.",
        "При ошибочном выборе сразу отмените замену.",
        "Закройте окно вручную после проверки.",
        "При сообщении об устаревших данных заново откройте проверку.",
    ]:
        y = draw_bullet(pdf, item, right_x, y, 330, bullet_color=GREEN)
        y -= 10

    draw_card(
        pdf,
        42,
        90,
        730,
        112,
        "Не входит в первую версию",
        "Перенос фактических часов и истории Time Doctor; изменение завершённых задач; автоматическое объединение долей при конфликте; замена сразу в нескольких эпиках; постоянный журнал кадровых операций.",
        accent=RED,
        fill=RED_PALE,
    )
    pdf.showPage()


def build():
    required = [
        "01-epic-drawer-action.png",
        "02-replacement-preview.png",
        "03-replacement-preview-narrow.png",
        "04-replacement-result.png",
        "05-replacement-undo.png",
    ]
    missing = [name for name in required if not (SHOTS / name).exists()]
    if missing:
        raise FileNotFoundError(f"Missing real UI screenshots: {', '.join(missing)}")

    setup_fonts()
    OUT.mkdir(parents=True, exist_ok=True)
    TMP.mkdir(parents=True, exist_ok=True)

    drawer_crop = crop_image(
        "01-epic-drawer-action.png", (720, 0, 1440, 900), "drawer-action.png"
    )
    preview_crop = crop_image(
        "02-replacement-preview.png", (300, 115, 1140, 805), "replacement-preview.png"
    )
    result_crop = crop_image(
        "04-replacement-result.png", (300, 115, 1140, 805), "replacement-result.png"
    )
    undo_crop = crop_image(
        "05-replacement-undo.png", (300, 115, 1140, 805), "replacement-undo.png"
    )

    pdf = canvas.Canvas(str(PDF_PATH), pagesize=(PAGE_W, PAGE_H), pageCompression=1)
    pdf.setTitle("Замена сотрудника по эпику - инструкция для project manager")
    pdf.setAuthor("GanttBB")
    pdf.setSubject("Безопасная массовая замена сотрудника в задачах выбранного эпика")

    cover_page(pdf)
    start_page(pdf, drawer_crop)
    preview_page(pdf, preview_crop)
    apply_page(pdf, result_crop)
    undo_page(pdf, undo_crop)
    narrow_page(pdf, SHOTS / "03-replacement-preview-narrow.png")
    checklist_page(pdf)
    pdf.save()
    print(PDF_PATH)


if __name__ == "__main__":
    build()

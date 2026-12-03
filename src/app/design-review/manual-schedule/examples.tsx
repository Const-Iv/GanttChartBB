import { useState, type ReactNode } from "react";
import { parseWorkHoursInput } from "@/lib/workHoursFormat";
import type { DecisionId } from "@/lib/design-review/manualScheduleReview";
import { resolveTaskTimingChangeFlow } from "@/lib/gantt/taskTimingChangeFlow";
import { resolveWorkspaceSaveStatusPresentation } from "@/lib/workspaceSaveStatusPresentation";
import ui from "./review.module.css";

const weekdays = [14, 15, 16, 17, 18, 21];
type Line = { name: string; day: number; fact?: boolean };

function CalendarGrid({ lines, move }: { lines: Line[]; move?: (day: number) => void }) {
  return (
    <div className={ui.gridWrap}>
      <table className={ui.calendar}>
        <caption>Декабрь 2026</caption>
        <thead>
          <tr>
            <th>Работа</th>
            {weekdays.map((day) => (
              <th key={day}>{day}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.name}>
              <th scope="row">{line.name}</th>
              {weekdays.map((day) => (
                <td
                  key={day}
                  onDragOver={move ? (event) => event.preventDefault() : undefined}
                  onDrop={
                    move
                      ? (event) => {
                          event.preventDefault();
                          if (event.dataTransfer.getData("text/plain") === "schedule-review") move(day);
                        }
                      : undefined
                  }
                >
                  {day === line.day && (
                    <span
                      className={line.fact ? ui.fact : ui.bar}
                      aria-label={line.name + ", " + day + " декабря"}
                      draggable={Boolean(move && !line.fact)}
                      onDragStart={(event) => event.dataTransfer.setData("text/plain", "schedule-review")}
                    >
                      {day}
                    </span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Rows({ entries }: { entries: [string, string][] }) {
  return (
    <dl className={ui.rows}>
      {entries.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
function Note({ children }: { children: ReactNode }) {
  return (
    <p className={ui.note} role="status">
      {children}
    </p>
  );
}
function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (value: string) => void;
}) {
  return (
    <label className={ui.field}>
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map(([id, text]) => (
          <option key={id} value={id}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

function Chain() {
  const [whole, setWhole] = useState(false);
  const [moved, setMoved] = useState(false);
  const [layout, setLayout] = useState(16);
  const [applied, setApplied] = useState(false);
  const text = moved ? 15 : 14;
  const next = Math.max(layout, text) === 18 ? 21 : Math.max(layout, text) + 1;
  const publication = whole && moved ? Math.max(18, next) : next;
  return (
    <>
      <CalendarGrid
        lines={[
          { name: "Текст", day: text },
          { name: "Макет", day: layout },
          { name: "Публикация", day: publication },
        ]}
      />
      <p>Публикация ждёт текст и макет. Задержка — один рабочий день.</p>
      {!moved && (
        <Rows
          entries={[
            ["Только текст", "Текст 15-го, публикация 17-го"],
            ["Всю цепочку", "Текст 15-го, публикация 18-го"],
            ["Макет в обоих вариантах", "16 декабря"],
          ]}
        />
      )}
      <div className={ui.buttons}>
        {[false, true].map((value) => (
          <button
            key={String(value)}
            type="button"
            aria-pressed={moved && whole === value}
            onClick={() => {
              setWhole(value);
              setMoved(true);
              setLayout(16);
              setApplied(false);
            }}
          >
            {value ? "Всю цепочку" : "Только эту задачу"}
          </button>
        ))}
      </div>
      {moved && (
        <>
          <Note>
            {applied ? "Сохранено в примере." : "Предпросмотр."} Текст — 15-го, макет — {layout}-го,
            публикация — {publication}-го.{" "}
            {whole ? "Выбранный день публикации — 18-е." : "Публикация рассчитывается автоматически."}
          </Note>
          {applied ? (
            <Choice
              label="Готовность макета после сохранения"
              value={String(layout)}
              options={[
                ["15", "15 декабря"],
                ["16", "16 декабря"],
                ["18", "18 декабря"],
              ]}
              onChange={(value) => setLayout(Number(value))}
            />
          ) : (
            <div className={ui.buttons}>
              <button onClick={() => setApplied(true)}>Сохранить перенос</button>
              <button
                onClick={() => {
                  setMoved(false);
                  setWhole(false);
                  setLayout(16);
                }}
              >
                Отмена
              </button>
            </div>
          )}
        </>
      )}
      <details>
        <summary>Связь без задержки</summary>
        <p>
          Если текст и макет готовы 3 декабря и обе связи разрешают начать в тот же день, однодневная
          публикация может остаться на 3-м. Если текст займёт ещё и 4-е, публикация возможна с 4-го.
        </p>
      </details>
    </>
  );
}

function DateRule() {
  const [day, setDay] = useState(16);
  const [message, setMessage] = useState("");
  const tryDay = (value: number) => {
    if (value < 16) {
      setMessage("Начать можно с 16 декабря. Перенос не сохранён.");
      return;
    }
    setDay(value);
    setMessage("Сохранено. Условие «не раньше 16 декабря» действует.");
  };
  return (
    <>
      <CalendarGrid lines={[{ name: "Текст", day }]} move={tryDay} />
      <Rows
        entries={[
          ["Плановая дата", day + " декабря"],
          ["Обязательное условие", "Не раньше 16 декабря"],
        ]}
      />
      <div className={ui.buttons}>
        <button onClick={() => tryDay(15)}>Поставить на 15-е</button>
        <button onClick={() => tryDay(17)}>Поставить на 17-е</button>
      </div>
      {message && <Note>{message}</Note>}
      {message.startsWith("Начать можно") && (
        <>
          <button onClick={() => tryDay(16)}>Поставить на 16-е</button>
          <details>
            <summary>Открыть условие задачи</summary>
            <Rows
              entries={[
                ["Тип", "Начать не раньше"],
                ["Дата ограничения", "16 декабря"],
                ["Происхождение", "В старой задаче не указано"],
              ]}
            />
          </details>
        </>
      )}
    </>
  );
}

function Load() {
  const [two, setTwo] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [state, setState] = useState<"initial" | "preview" | "saved">("initial");
  const change = (fn: () => void) => {
    fn();
    setState("initial");
  };
  const day = state === "initial" ? 14 : 16;
  return (
    <>
      <Choice
        label="Назначения"
        value={two ? "two" : "one"}
        options={[
          ["one", "Только Константин"],
          ["two", "Константин и Анна"],
        ]}
        onChange={(v) => change(() => setTwo(v === "two"))}
      />
      <label className={ui.check}>
        <input
          type="checkbox"
          checked={blocked}
          onChange={(e) => change(() => setBlocked(e.target.checked))}
        />
        Предшественник разрешает начало с 17-го
      </label>
      <Rows
        entries={[
          ["День " + (state === "preview" ? "в предпросмотре" : "в плане"), day + " декабря"],
          ["Константин", "2 ч по плану"],
          ...(two ? [["Анна", "1 ч по плану"] as [string, string]] : []),
        ]}
      />
      {state === "initial" && (
        <>
          <p>
            14 декабря до переноса: Константин — 2 ч из 8.{two && " Анна — 1 ч из 8."} У этой задачи 16-го
            пока 0 ч.
          </p>
          <button onClick={() => setState("preview")}>Перенести на 16-е</button>
        </>
      )}
      {state !== "initial" && (
        <Note>
          {blocked ? "Запрет: 16-го ещё действует обязательная связь. " : ""}Константин · 16 декабря ·
          запланировано 2 ч, доступно 0 ч. Перегрузка 2 ч.{" "}
          {two ? "Анна — 1 ч при доступных 8 ч. Всего по задаче 3 ч." : ""}{" "}
          {state === "saved" ? "Сохранено. Те же часы видны в загрузке." : ""}
        </Note>
      )}
      {state === "preview" && (
        <div className={ui.buttons}>
          {blocked ? (
            <details>
              <summary>Открыть мешающую задачу</summary>
              <p>Согласование заканчивается 16-го. Публикация может начаться 17-го.</p>
            </details>
          ) : (
            <button onClick={() => setState("saved")}>Перенести с перегрузкой</button>
          )}
          <button onClick={() => setState("initial")}>Отмена</button>
        </div>
      )}
    </>
  );
}

function Remaining() {
  const [day, setDay] = useState(16);
  const [kind, setKind] = useState("known");
  const [message, setMessage] = useState("");
  const move = (d: number) => {
    if (kind === "empty") {
      setMessage("Вся работа выполнена. Переносить нечего.");
      return;
    }
    if (kind === "unknown") {
      setMessage("Уточните оставшиеся часы в карточке задачи.");
      return;
    }
    if (d <= 14) {
      setMessage("14-го уже записан факт. Выберите более поздний рабочий день.");
      return;
    }
    setDay(d);
    setMessage("Сохранено в примере. Факт остаётся 14-го, остаток начинается " + d + "-го.");
  };
  return (
    <>
      <Choice
        label="Остаток работы"
        value={kind}
        options={[
          ["known", "Известен · 2 ч"],
          ["empty", "0 ч"],
          ["unknown", "Неизвестен"],
        ]}
        onChange={(v) => {
          setKind(v);
          setDay(16);
          setMessage("");
        }}
      />
      <CalendarGrid
        lines={[
          { name: "Факт · 3 ч", day: 14, fact: true },
          ...(kind === "known" ? [{ name: "Остаток · 2 ч", day }] : []),
        ]}
        move={move}
      />
      <p>Перетащите полосу остатка на день или выберите дату ниже.</p>
      <div className={ui.buttons}>
        <button onClick={() => move(18)}>Остаток на 18-е</button>
        <button onClick={() => move(14)}>Остаток на 14-е</button>
      </div>
      {message && <Note>{message}</Note>}
    </>
  );
}

function Entry() {
  const [daily, setDaily] = useState(false);
  const [phase, setPhase] = useState("ready");
  const [message, setMessage] = useState("");
  return (
    <>
      <Rows
        entries={[
          ["Шкала", daily ? "Дни" : "Недели"],
          ["Расчёт", phase === "ready" ? "Актуален" : phase === "error" ? "Ошибка" : "Обновляем план"],
        ]}
      />
      <Choice
        label="Состояние расчёта"
        value={phase}
        options={[
          ["ready", "Актуален"],
          ["stale", "Обновляется"],
          ["error", "Завершился ошибкой"],
        ]}
        onChange={(v) => {
          setPhase(v);
          setMessage("");
        }}
      />
      <div className={ui.buttons}>
        {!daily && <button onClick={() => setDaily(true)}>Перейти к дням</button>}
        {phase !== "ready" && (
          <button
            onClick={() => {
              setPhase("ready");
              setMessage("Расчёт актуален.");
            }}
          >
            {phase === "error" ? "Повторить расчёт" : "Завершить расчёт в примере"}
          </button>
        )}
        <button
          disabled={!daily || phase !== "ready"}
          onClick={() => setMessage("Сохранено. Работа перенесена на 17 декабря.")}
        >
          Перенести на 17-е
        </button>
      </div>
      {message && <Note>{message}</Note>}
    </>
  );
}

function Save() {
  const [condition, setCondition] = useState("same");
  const [result, setResult] = useState("");
  const saved = result === "saved";
  const pending = result === "unknown";
  const confirm = () =>
    setResult(
      condition === "block"
        ? "blocked"
        : condition === "more" && result !== "changed"
          ? "changed"
          : condition === "lost" || condition === "refused"
            ? "unknown"
            : "saved",
    );
  const messages: Record<string, string> = {
    changed: "У Анны будет 14 ч при доступных 8 ч. При первом выборе было 10 ч.",
    blocked: "Появилась обязательная связь. Публикация возможна с 18 декабря.",
    unknown: "Проверяем сохранение. Ответ сервера не получен.",
    saved: "Сохранено. Публикация стоит на 18 декабря. Цепочка перенесена один раз.",
    refused: "Первая попытка отклонена. Публикация осталась на 17-м.",
    cancel: "Отменено. Публикация осталась на 17-м.",
  };
  return (
    <>
      <p>Первое предупреждение: у Анны 10 ч при доступных 8 ч.</p>
      <Choice
        label="Что произошло до подтверждения или получения ответа"
        value={condition}
        options={[
          ["same", "Ничего существенного"],
          ["more", "Нагрузка выросла до 14 ч"],
          ["block", "Добавлена обязательная связь"],
          ["lost", "Запись прошла, ответ потерян"],
          ["refused", "Ответ потерян, запись отклонена"],
        ]}
        onChange={(v) => {
          setCondition(v);
          setResult("");
        }}
      />
      {result && <Note>{messages[result]}</Note>}
      <div className={ui.buttons}>
        {pending ? (
          <button onClick={() => setResult(condition === "refused" ? "refused" : "saved")}>
            Проверить исход попытки
          </button>
        ) : (
          !saved &&
          result !== "blocked" &&
          result !== "cancel" && (
            <button
              onClick={
                result === "refused"
                  ? () => {
                      setCondition("same");
                      setResult("");
                    }
                  : confirm
              }
            >
              {result === "refused"
                ? "Перепроверить условия"
                : result === "changed"
                  ? "Перенести с нагрузкой 14 ч"
                  : "Подтвердить перенос"}
            </button>
          )
        )}
        {result === "blocked" && (
          <details>
            <summary>Открыть мешающую задачу</summary>
            <p>Согласование заканчивается 17-го. Задержка связи — один рабочий день.</p>
          </details>
        )}
        {!pending && !saved && !["cancel", "refused"].includes(result) && (
          <button onClick={() => setResult("cancel")}>Отмена</button>
        )}
      </div>
    </>
  );
}

function Trial() {
  const [trial, setTrial] = useState<number | null>(null);
  const [view, setView] = useState("first");
  const value = view === "first" ? (trial ?? 40) : 40;
  return (
    <>
      <Choice
        label="Где смотрим норму Евгении"
        value={view}
        options={[
          ["first", "Сценарий «Декабрь»"],
          ["other", "Другой сценарий"],
          ["catalog", "Каталог сотрудников"],
        ]}
        onChange={setView}
      />
      <Rows
        entries={[
          ["Норма, ч/нед", String(value)],
          ["Административная работа", "2,5 ч"],
          ["На задачи", (value - 2.5).toLocaleString("ru-RU") + " ч"],
          ["Записей в общем каталоге", "1"],
        ]}
      />
      {view === "first" && (
        <>
          <p>И строка задачи, и строка внутри эпика используют {value} ч/нед.</p>
          <div className={ui.buttons}>
            <button onClick={() => setTrial(32)}>Попробовать 32 ч</button>
            <button disabled={trial === null} onClick={() => setTrial(null)}>
              Сбросить пробу
            </button>
          </div>
        </>
      )}
    </>
  );
}
function Catalog() {
  const [inserted, setInserted] = useState(false);
  const [notice, setNotice] = useState("");
  return (
    <>
      <Rows
        entries={[
          ["С 3 ноября", "40 ч"],
          ...(inserted ? [["С 14 декабря", "35 ч"] as [string, string]] : []),
          ["С 21 декабря", "38 ч"],
          ["Административный вычет", "2,5 ч"],
        ]}
      />
      <div className={ui.buttons}>
        <button onClick={() => setNotice("40,0 ч совпадает с нормой на 7 декабря. Новых записей: 0.")}>
          Сохранить 40,0 ч с 7-го
        </button>
        <button
          onClick={() => {
            setNotice(
              inserted
                ? "35 ч уже действует с 14 декабря. Новых записей: 0."
                : "Записана одна новая норма с 14 декабря. Норма с 21-го сохранена.",
            );
            setInserted(true);
          }}
        >
          Сохранить 35 ч с 14-го
        </button>
      </div>
      {notice && <Note>{notice}</Note>}
    </>
  );
}

export function ProposedExample({ id }: { id: DecisionId }) {
  const [run, setRun] = useState(0);
  const Examples = {
    chain: Chain,
    date: DateRule,
    load: Load,
    remaining: Remaining,
    entry: Entry,
    save: Save,
    trial: Trial,
    catalog: Catalog,
  };
  const Example = Examples[id];
  return (
    <>
      <Example key={run} />
      <button type="button" className={ui.resetDemo} onClick={() => setRun(run + 1)}>
        Начать пример заново
      </button>
    </>
  );
}

export function CurrentExample({ id }: { id: DecisionId }) {
  const [result, setResult] = useState("");
  const [status, setStatus] = useState<"saved" | "error">("saved");
  if (id === "chain")
    return (
      <div className={ui.fragment}>
        <strong>Есть зависимые задачи</strong>
        <p>От задачи «Текст» зависят другие задачи. Что сделать?</p>
        <div className={ui.stack}>
          {["Переместить только эту задачу", "Переместить всю цепочку", "Отменить"].map((label, i) => (
            <button
              key={label}
              onClick={() =>
                setResult(
                  [
                    "В обработчике фиксируется текущий старт последователя.",
                    "В обработчике сдвигаются даты выбранной цепочки.",
                    "Исходные даты сохранены.",
                  ][i],
                )
              }
            >
              {label}
            </button>
          ))}
        </div>
        {result && <Note>{result}</Note>}
      </div>
    );
  if (id === "load")
    return (
      <>
        <p>Однодневная работа движется с 14-го на занятое 16-е.</p>
        <button
          onClick={() => {
            const outcome = resolveTaskTimingChangeFlow({
              mode: "move",
              startDeltaDays: 2,
              successorCount: 0,
              violations: [
                {
                  kind: "resource_overload",
                  date: new Date(2026, 11, 16),
                  isBlocking: false,
                  details: [
                    { resourceId: "example", name: "Константин", requiredHours: 2, availableHours: 0 },
                  ],
                },
              ],
            });
            setResult(
              outcome.kind === "apply-now"
                ? "Действующий обработчик применяет перенос вперёд без предупреждения."
                : outcome.kind,
            );
          }}
        >
          Проверить текущий обработчик
        </button>
        {result && <Note>{result}</Note>}
      </>
    );
  if (id === "date")
    return (
      <>
        <Rows
          entries={[
            ["Ограничение даты", "SNET · Начать не раньше"],
            ["Дата ограничения", "16 декабря"],
          ]}
        />
        <p>Одна строка в карточке задаёт обязательную границу.</p>
      </>
    );
  if (id === "remaining")
    return (
      <>
        <CalendarGrid
          lines={[
            { name: "Факт", day: 14, fact: true },
            { name: "Остаток", day: 16 },
          ]}
        />
        <p>Карточка меняет даты сегментов, мышь перемещает сегмент на полосе.</p>
      </>
    );
  if (id === "entry")
    return (
      <>
        <Rows
          entries={[
            ["Шкала Ганта", "Недели"],
            ["Состояние", "Расчёт актуален"],
          ]}
        />
        <p>Полоса в недельном масштабе не реагирует на перетаскивание даты.</p>
      </>
    );
  if (id === "save")
    return (
      <>
        <Rows entries={[["Статус проекта", resolveWorkspaceSaveStatusPresentation(status).label]]} />
        <button onClick={() => setStatus(status === "saved" ? "error" : "saved")}>
          {status === "saved" ? "Показать ошибку записи" : "Вернуть исходный статус"}
        </button>
      </>
    );
  if (id === "trial")
    return (
      <>
        <label className={ui.field}>
          Загрузка (ч/нед)
          <input
            type="text"
            defaultValue="40:00"
            title="Загрузка (ч/нед) - изменение обновит каталог ресурсов"
            onBlur={(e) => {
              if (parseWorkHoursInput(e.target.value) !== null)
                setResult("Число отправляется в историю общего каталога с даты начала сценария.");
            }}
          />
        </label>
        {result && <Note>{result}</Note>}
      </>
    );
  return (
    <>
      <strong>История загрузки</strong>
      <Rows
        entries={[
          ["Дата", "03.11.2026"],
          ["Загрузка (ч/нед)", "40"],
        ]}
      />
      <p>Старая форма записывает введённое число для выбранной даты.</p>
    </>
  );
}

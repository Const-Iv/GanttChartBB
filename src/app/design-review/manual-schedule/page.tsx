"use client";

import Image from "next/image";
import { useRef, useState, useSyncExternalStore } from "react";
import {
  buildManualSchedulePrompt,
  decisions,
  manualScheduleStorage,
  readManualScheduleChoices,
  type Choice,
  type Choices,
  type DecisionId,
} from "@/lib/design-review/manualScheduleReview";
import { CurrentExample, ProposedExample } from "./examples";
import ui from "./review.module.css";

const captures = {
  gantt: ["gantt", "Полоса задачи на Ганте", 2304, 53],
  card: ["card", "Карточка задачи с датой и остатком", 520, 850],
  catalog: ["catalog", "История недельных часов в каталоге", 1232, 53],
  row: ["scenario-row", "Поле часов в строке сценария", 1218, 114],
  epic: ["scenario-epic", "Поле часов внутри эпика", 1218, 51],
} as const;
const evidence: Record<DecisionId, (keyof typeof captures)[]> = {
  chain: ["gantt"],
  date: ["card"],
  load: ["gantt", "card"],
  remaining: ["card", "gantt"],
  entry: ["gantt"],
  save: ["gantt"],
  trial: ["row", "epic"],
  catalog: ["catalog"],
};

function SourceEvidence({ id }: { id: DecisionId }) {
  return (
    <details className={ui.sources}>
      <summary>Снимки действующего интерфейса</summary>
      {evidence[id].map((key) => {
        const [file, label, width, height] = captures[key];
        const url = "/gant/design-review/manual-schedule/" + file + ".png";
        return (
          <figure key={key} className={ui.capture}>
            <figcaption>{label}</figcaption>
            <a href={url} target="_blank" rel="noreferrer" aria-label={label + " в полном размере"}>
              <Image unoptimized src={url} width={width} height={height} alt={label} />
            </a>
          </figure>
        );
      })}
    </details>
  );
}

const subscribeHydration = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export default function ManualScheduleReviewPage() {
  const ready = useSyncExternalStore(subscribeHydration, clientSnapshot, serverSnapshot);
  return ready ? <ManualScheduleReview /> : <main className={ui.page}>Загружаем примеры…</main>;
}

function ManualScheduleReview() {
  const [active, setActive] = useState<DecisionId>("chain");
  const [initial] = useState(() => {
    try {
      return {
        choices: readManualScheduleChoices(window.localStorage.getItem(manualScheduleStorage)),
        error: false,
      };
    } catch {
      return { choices: {}, error: true };
    }
  });
  const [choices, setChoices] = useState<Choices>(initial.choices);
  const [feedback, setFeedback] = useState("");
  const [storageError, setStorageError] = useState(initial.error);
  const promptField = useRef<HTMLTextAreaElement>(null);

  const decision = decisions.find((item) => item.id === active) ?? decisions[0];
  const choice = choices[active] ?? { enabled: false, comment: "" };
  const count = decisions.filter((item) => choices[item.id]?.enabled).length;
  const prompt = buildManualSchedulePrompt(choices);
  const persist = (next: Choices) => {
    setChoices(next);
    setFeedback("");
    try {
      window.localStorage.setItem(manualScheduleStorage, JSON.stringify(next));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  };
  const change = (patch: Partial<Choice>) => persist({ ...choices, [active]: { ...choice, ...patch } });
  const copy = async () => {
    const field = promptField.current;
    if (!field || !prompt) return;
    field.focus();
    field.select();
    try {
      await navigator.clipboard.writeText(prompt);
      setFeedback("Текст скопирован.");
    } catch {
      setFeedback("Текст выделен. Нажмите Cmd/Ctrl+C, чтобы скопировать.");
    }
  };

  return (
    <main className={ui.page}>
      <header className={ui.header}>
        <div>
          <h1>Ручной перенос задач и нормы часов</h1>
          <p>
            Проверьте последствия на примерах. Выбранные решения и ваши комментарии войдут в задание на
            реализацию.
          </p>
        </div>
        <a href="#implementation">
          К заданию · {count} из {decisions.length}
        </a>
      </header>
      <div className={ui.layout}>
        <nav className={ui.navigation} aria-label="Решения">
          {decisions.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-current={active === item.id ? "true" : undefined}
              onClick={() => setActive(item.id)}
            >
              <span>{item.title}</span>
              {choices[item.id]?.enabled && <span aria-label="взято в работу">✓</span>}
            </button>
          ))}
        </nav>
        <section className={ui.topic} aria-labelledby="topic-heading">
          <h2 id="topic-heading">{decision.title}</h2>
          <div className={ui.compare} key={active}>
            <section aria-label="Сейчас" className={ui.panel}>
              <h3>Сейчас</h3>
              <p>{decision.current}</p>
              <CurrentExample id={active} />
              <SourceEvidence id={active} />
              <details className={ui.sources}>
                <summary>Источник в приложении</summary>
                <p>{decision.source}</p>
              </details>
            </section>
            <section aria-label="Предлагаемый вариант" className={ui.panel}>
              <h3>Предлагаемый вариант</h3>
              <h4>{decision.option}</h4>
              <ProposedExample id={active} />
              <details className={ui.sources}>
                <summary>Что изменится</summary>
                <p>{decision.summary}</p>
                <p>{decision.tradeoff}</p>
              </details>
            </section>
          </div>
          <fieldset className={ui.selection}>
            <legend>Ваше решение</legend>
            <label className={ui.check}>
              <input
                type="checkbox"
                checked={choice.enabled}
                onChange={(event) => change({ enabled: event.target.checked })}
              />
              Взять в работу
            </label>
            {choice.enabled && (
              <label className={ui.check}>
                <input name={active} type="radio" checked readOnly />
                {decision.option}
              </label>
            )}
            <div className={ui.field}>
              <label htmlFor="decision-comment">Комментарий к решению</label>
              <textarea
                id="decision-comment"
                rows={2}
                value={choice.comment}
                onChange={(event) => change({ comment: event.target.value })}
              />
            </div>
          </fieldset>
        </section>
      </div>
      <section id="implementation" className={ui.output}>
        <h2>Готовый prompt для нового чата</h2>
        <p>
          Выбрано решений: {count} из {decisions.length}. Отправьте готовый текст в новом чате этой рабочей
          копии.
        </p>
        <div className={ui.buttons}>
          <button
            disabled={count === decisions.length}
            onClick={() =>
              persist(
                Object.fromEntries(
                  decisions.map(({ id }) => [id, { enabled: true, comment: choices[id]?.comment ?? "" }]),
                ),
              )
            }
          >
            Взять все решения в работу
          </button>
          <button
            disabled={!count}
            onClick={() =>
              persist(
                Object.fromEntries(
                  decisions.map(({ id }) => [id, { enabled: false, comment: choices[id]?.comment ?? "" }]),
                ),
              )
            }
          >
            Снять весь выбор
          </button>
        </div>
        <div className={ui.field}>
          <label htmlFor="implementation-command">Prompt для реализации</label>
          <textarea
            id="implementation-command"
            className={ui.prompt}
            ref={promptField}
            readOnly
            rows={7}
            value={prompt}
            placeholder="Здесь появятся выбранные решения."
          />
        </div>
        <button className={ui.copy} disabled={!prompt} onClick={copy}>
          Скопировать prompt
        </button>
        <span className={ui.feedback} role="status">
          {feedback}
        </span>
        {storageError && (
          <p role="alert">
            Браузер не смог восстановить или записать выбор. Перед закрытием страницы скопируйте готовый
            текст.
          </p>
        )}
      </section>
    </main>
  );
}

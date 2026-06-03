# Skill Governance Review

Дата: 2026-06-03

## Короткое решение

- Skills не удалять, не отключать и не переносить в quarantine.
- Недостающие trust cards создать и оставить на ручной review.
- Description compaction не применять в этом GanttBB worktree, потому что основные кандидаты находятся в `~/.codex/skills` и plugin cache, а не в файлах этого репозитория.
- Для каждого текущего skill оставить одну актуальную карточку; старые hash-дубли удалить после подтверждения владельца.

## Что уже закрыто

- `npm run agent-skills:health` создал 58 новых карточек.
- По подтверждению владельца удалены 46 старых hash-дублей карточек.
- В `.agent-optimization/skill-cards/` осталось 115 карточек: 114 для текущих skills и одна project behavior карточка `ganttbb-codex-behavior`.
- Повторный `npm run agent-skills:health` стабилен: `Coverage: 114/114`, `Missing: 0`, `High-attention missing: 0`, `New cards: 0`, `Inventory changed: no`.
- Повторный `npm run agent-skills:monitor` стабилен: `Skill health unchanged: 114 skills, coverage 114/114`.
- `npm run agent-skills:audit -- --include-logs --months 3 --out .agent-optimization/reports/skill-cleaner-latest.md` подтверждает `missing_skill_targets: 0`.

## На что смотреть владельцу

- `generated-review` означает, что карточка создана автоматически и ее нужно быстро просмотреть перед повышением доверия.
- `risk: medium` для personal/plugin skills не означает проблему. Это значит, что источник находится вне GanttBB и может измениться при обновлении личной среды или plugin cache.
- `unused candidates` из audit не являются сигналом к удалению. Это эвристика по логам, а не доказательство ненужности.
- `Duplicates By Body Hash` у BMAD skills не является автоматическим cleanup-сигналом: BMAD entrypoints могут иметь общую шаблонную основу.

## Убранный шум в карточках

После `agent-skills:health` в каталоге `.agent-optimization/skill-cards/` стало 161 карточка на 114 текущих skills. Это произошло из-за версионных hash-id у personal/plugin skills: для части skills есть две карточки с одним base-id и разными hash suffix.

Это не ломало health coverage, но создавало шум для ручного review. После подтверждения владельца старые hash-дубли удалены. Rollback до коммита возможен через git restore для удаленных tracked карточек.

Текущее состояние:

- 114 текущих skills покрыты карточками.
- `ganttbb-codex-behavior` оставлен как отдельная project behavior карточка.
- Старые карточки для прежних personal/plugin hash-id удалены из worktree diff.

## Что не делать

- Не удалять skills из `~/.codex/skills`.
- Не редактировать plugin cache.
- Не применять suggested descriptions автоматически.
- Не считать zero-usage достаточным основанием для удаления.
- Не коммитить и не пушить без явного решения владельца.

## Рекомендация

Первый полезный шаг выполнен: карточки покрывают все skills, а дубли карточек убраны. Следующий безопасный шаг - ручной review generated cards. Глобальное сжатие описаний лучше вынести в отдельную задачу по личной Codex-среде, потому что оно находится вне GanttBB worktree.

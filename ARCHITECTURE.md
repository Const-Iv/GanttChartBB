# Project Architecture: Business Booster 6.0 (Gantt)

## 📋 Project Overview

A professional Gantt chart project management tool with CPM (Critical Path Method) auto-scheduling, built for Business Booster branding. Features advanced dependency types, date constraints, progress tracking, and drag-and-drop task management.

**MVP статус**: ✅ **COMPLETED** — завершена начальная фаза разработки.  
**Планирование**: по рабочим дням (пн–пт), выходные разрывают задачи.

---

## 🛠️ Tech Stack

- **Framework**: Next.js 16.1.2 (React 19, App Router, Turbopack)
- **Styling**: Tailwind CSS v4 (CSS-based configuration)
- **Icons**: Lucide React
- **Language**: TypeScript
- **Drag & Drop**: HTML5 Drag and Drop API
- **Deployment**: Ready for Vercel/Next.js hosting

---

## 🧱 Core Architecture (MVP)

- **Stack**: Next.js + Tailwind
- **Data-driven Gantt**: centralized scheduling engine `calculateSchedule(...)`
- **Single source of truth**: in-memory `tasks` array + derived `useMemo`

---

## 🧩 Default Seed Data (MVP)

- **Project name**: `Business Booster 6.0`
- **Groups**:
  - `Курс 1` — #10B981
  - `Курс 2` — #FFD200
  - `Курс 3` — #3B82F6
- **Team**:
  - Полина Ефремова — методист (40 ч/нед)
  - Ася Борсук — дизайнер (40 ч/нед)
  - Илья Чернышев — видеомонтажер (40 ч/нед)
- **Task Types**:
  - "Написать тезисы" → методист → 1000 символов
  - "Создать слайды" → дизайнер → 20 слайдов
  - "Монтаж ролика" → видеомонтажер → 1 ролик
- **Work Norms**:
  - 1000 символов → 4 часа
  - 1 слайд → 30 минут
  - 1 ролик → 90 минут
- **Default Tasks**:
  - Курсы 1–3, уроки 1.1/1.2 и 2.1/2.2 и 3.1/3.2
  - Внутри урока: тезисы → слайды → монтаж (FS)
  - Методист: тезисы в цепочке по урокам
  - Все задачи сразу назначены исполнителям

## 🎨 Branding (Business Booster)

Colors defined in `Brandbook/colors.txt`:

- **brand-yellow**: `#FFD200` - Primary/Accent (buttons, highlights, active states)
- **brand-black**: `#000000` - Text and headings
- **brand-gray**: `#E5E7EB` - Borders, grid lines, neutral elements
- **brand-white**: `#FFFFFF` - Background (airiness)

**Logo**: `public/logo-bb.png` (from `Brandbook/Logo BB on white bg.png`)
  - **Size**: 100x100px (prominently displayed in header)
  - **Position**: Top-left of header, before project name

---

## 📐 Layout Constants

```typescript
const ROW_HEIGHT = 72;           // Height of each task row (px)
const HEADER_HEIGHT = 48;        // Timeline header height (px)
const TASK_NAME_WIDTH = 375;     // Sticky sidebar width (px)
const DAY_WIDTH = 100;           // Width of one day column (px)
const BAR_HEIGHT = 24;           // Height of task bar (px)
const DAY_MS = 24 * 60 * 60 * 1000; // Milliseconds in a day
```

**Main Header**: 80px height (`h-20`) - accommodates logo (100x100px)  
**Timeline Header**: 48px height (`HEADER_HEIGHT`)

---

## 📊 Data Structure

### Group Interface

```typescript
interface Group {
  id: string;                    // Unique identifier
  name: string;                  // Group name (editable)
  color: string;                 // Color for group header (hex)
  isCollapsed: boolean;          // Collapse state
  order: number;                 // Display order
}
```

### Dependency Interface (NEW)

```typescript
interface Dependency {
  predecessorId: string;         // ID of predecessor task
  type: 'FS' | 'SS' | 'FF' | 'SF'; // Dependency type
  lag: number;                   // Lag/Lead days (positive = lag, negative = lead)
}
```

**Dependency Types**:
- **FS (Finish-Start)**: Successor starts after predecessor finishes (default)
- **SS (Start-Start)**: Both tasks start together
- **FF (Finish-Finish)**: Both tasks finish together
- **SF (Start-Finish)**: Successor finishes when predecessor starts

### Task Interface

```typescript
interface Task {
  id: string;                    // Unique identifier
  name: string;                  // Task name (editable)
  startDate: Date;               // Calculated by CPM
  duration: number;              // Days (editable for leaf tasks, auto for parents)
  dependencies: Dependency[];    // Array of dependency objects (NEW format)
  status: 'todo' | 'in-progress' | 'done';
  
  // Hierarchy fields
  groupId: string;               // ID of the group this task belongs to
  parentId: string | null;       // ID of parent task (null = root task/epic)
  isParent: boolean;             // Has child tasks (true = Epic)
  isCollapsed: boolean;          // Collapse state (for parent tasks)
  level: number;                 // Nesting level (0 = Epic, 1 = Subtask, MAX = 1)
  order: number;                 // Display order within group (NEW)
  
  // Critical Path Method fields
  earlyStart?: Date;             // ES - earliest possible start
  earlyFinish?: Date;            // EF - earliest possible finish
  lateStart?: Date;              // LS - latest allowed start
  lateFinish?: Date;             // LF - latest allowed finish
  float?: number;                // Slack/Float time in days
  isCritical?: boolean;          // true if float = 0
  
  // Date Constraints (NEW)
  constraintType?: 'ASAP' | 'ALAP' | 'SNET' | 'SNLT' | 'FNET' | 'FNLT' | 'MSO' | 'MFO';
  constraintDate?: Date | null;
  
  // Progress Tracking (NEW)
  progress?: number;             // 0-100% completion
  actualStart?: Date | null;     // Actual start date
  actualFinish?: Date | null;    // Actual finish date
  breakDates?: string[];         // YYYY-MM-DD pause dates inside task
}
```

**Constraint Types**:
- **ASAP** (As Soon As Possible) - Default, follows dependencies
- **ALAP** (As Late As Possible) - Starts at latest possible time
- **SNET** (Start No Earlier Than) - Must start on or after constraint date
- **SNLT** (Start No Later Than) - Must start on or before constraint date
- **FNET** (Finish No Earlier Than) - Must finish on or after constraint date
- **FNLT** (Finish No Later Than) - Must finish on or before constraint date
- **MSO** (Must Start On) - Must start exactly on constraint date
- **MFO** (Must Finish On) - Must finish exactly on constraint date

---

## 🧮 Core Logic: CPM Auto-Scheduling

### Algorithm: Full CPM (Critical Path Method)

**Implementation**: `calculateSchedule(tasks: Task[], projectStartDate: Date)`

**Three-Phase Algorithm**:

#### 1. Forward Pass (Early Start/Early Finish)
**Logic**:
1. **No dependencies**: Task starts at `projectStartDate` (ASAP by default)
2. **With dependencies**: Calculation depends on dependency type:
   - **FS**: `ES = EF_predecessor + lag`
   - **SS**: `ES = ES_predecessor + lag`
   - **FF**: `ES = EF_predecessor + lag - duration`
   - **SF**: `ES = ES_predecessor + lag - duration`
3. **Date constraints** are applied after dependency calculation
4. **Recursive calculation** with memoization for performance

**Formula**:
```
ES = max(calculated_from_dependencies, constraint_date) // for SNET, MSO
EF = ES + Duration
```

#### 2. Backward Pass (Late Start/Late Finish)
**Logic**:
1. **No successors**: Task's `LF = projectEnd`
2. **With successors**: Calculation depends on dependency type:
   - **FS**: `LF = LS_successor - lag`
   - **SS**: `LF = LS_successor - lag + duration`
   - **FF**: `LF = LF_successor - lag`
   - **SF**: `LF = LF_successor - lag + duration`
3. **Recursive calculation** from project end backwards

**Formula**:
```
LF = min(calculated_from_successors, constraint_date) // for FNLT, MFO
LS = LF - Duration
```

#### 3. Critical Path Detection
**Logic**:
1. **Float Calculation**: `Float = LS - ES` (in days)
2. **Critical Task**: Task with `Float = 0`
3. **Critical Path**: Chain of critical tasks from start to finish

**Formula**:
```
Float = LS - ES (запас времени)
isCritical = (Float === 0)
```

**Auto-updates** when:
- Task duration changes (+/- buttons, manual input)
- Project start date changes (calendar picker)
- Dependencies change (type or lag)
- Constraint type/date changes
- Task is moved via drag-and-drop

---

## ✅ CPM Logic (MVP Summary)

- **Full Forward/Backward pass**
- **Dependencies**: FS, SS, FF, SF + Lag/Lead
- **Date Constraints**: ASAP, ALAP, SNET, SNLT, FNET, FNLT, MSO, MFO
- **Working days**: расчеты по рабочим дням (пн–пт)

## 🎯 UI Features

### 1. Groups (Swimlanes)
- **Visual Structure**: Project phases/categories as collapsible sections
- **Header Design**: 
  - Full width (sidebar + timeline)
  - Height: 40px
  - Background: `group.color` with 20% opacity
  - Color picker for customization
  - Inline editable name
  - Task count display
  - Date range display (min start — max finish)
  - Collapse/expand button (ChevronDown/ChevronUp)
  - **"+ Добавить задачу"** button in header
- **Z-index**: 10 (sticky, above tasks)
- **Behavior**: 
  - All tasks must belong to a group
  - Groups can be created, renamed, recolored
  - Collapsing hides all tasks in group

### 2. Task Hierarchy (Epic → Subtask)
- **Structure**: **Strict 2-level limit** (Epic at level 0, Subtasks at level 1)
- **Epic Tasks** (level 0, isParent: true):
  - Duration auto-calculated (from earliest child start to latest child end)
  - Cannot manually edit duration
  - Display: Bold text, **yellow background** (`bg-yellow-50`), **folder icon**
  - Border accent with group color
  - Collapse/expand button to show/hide children
  - **"+ Подзадача" button** only available for epics
- **Subtasks** (level 1):
  - Created via "+ Подзадача" button on epic
  - Inherit groupId from parent
  - Manual duration control (+ / - buttons, inline edit)
  - Visual indent: `paddingLeft: ${12 + task.level * 20}px`
  - White background
  - **Cannot have children** (2-level limit enforced)
- **Visibility**: Hidden when parent is collapsed

### 3. InsertTaskLine Component (NEW)
- **Functionality**: Hover between tasks to reveal insertion point (sidebar only)
- **Visual**: Black circle with yellow "+" (inverts on hover)
- **Interactions**:
  - **Hover**: Shows mini popover with actions
  - **Click action**: Inserts task or epic
- **Popover Options**:
  - "Добавить задачу" - Inserts regular task
  - "Добавить эпик" - Inserts epic (root level)
- **Restriction**: Only shown for level 0 tasks (to prevent deep nesting)

### 4. Drag-and-Drop (NEW)
- **Implementation**: HTML5 Drag and Drop API
- **Capabilities**:
  - **Reorder tasks** within same group
  - **Move tasks between groups**
  - **Change parent** (make task a subtask of epic)
  - **Remove from parent** (drop before/after task at level 0)
  - **Gantt segment drag**: drag task body to create/remove breaks (moves right part only)
- **Visual Indicators**:
  - Dragged task becomes semi-transparent (`opacity-50`)
  - Blue line indicates insertion position (before/after)
  - Blue ring indicates dropping as child
- **Restrictions**:
  - Cannot nest subtask under another subtask (2-level limit)
  - Drop zones only show for valid operations

### 5. Sticky Sidebar (375px)
- **Position**: `sticky left-0`
- **Z-index**: 20 (normal), **100 when dropdown open** (dynamic)
- **Structure**: Clean multi-row layout per task (fixed height: `ROW_HEIGHT = 72px`)

#### Task Card Layout (Spacious Design)
**Layout**: `flex flex-col h-full justify-center gap-1 py-2 px-3`

**Row 1 - Task Name**:
- Drag handle (GripVertical icon) - appears on hover
- Toggle button (epics only) + Status emoji + Task name (bold, truncate)
- Delete button (absolute positioned, appears on hover)

**Row 2 - Duration**:
- Duration controls: `[-] X дней [+]` inline (or "X дней (авто)" for epics)
- Compact buttons for +/-
- Read-only display for parent tasks (auto-calculated duration)

**Row 3 - Progress** (NEW):
- Visual progress bar with yellow fill
- Percentage display
- Inline editable (click to change)

**Row 4 - Controls**:
- **CP badge**: Red pulsing dot + "CP" label (for critical tasks only)
- **Dep button**: "⚡ Dep: X (TYPE)" - shows dependency with type
  - Click opens dropdown with:
    - Checkbox list of available predecessors
    - Dependency type selector (FS, SS, FF, SF)
    - Lag input field (days)
    - Cycle detection prevents invalid links
- **Constraint button**: "📅 TYPE" - shows constraint type
  - Click opens dropdown with:
    - Constraint type selector
    - Calendar picker for constraint date
- **Manual start date**: inline date input sets `MSO`, with reset to `ASAP`
- **Sub button**: "+ Sub" (epics only, appears on hover)

**Key Design Principles**:
- **Compact vertical spacing** (72px row height)
- Fixed height ensures perfect alignment with Gantt bars
- All labels use `text-[10px]` or `text-xs` for compactness
- **Epic highlight**: Yellow background (`bg-yellow-50`), folder icon, group color border
- **Subtask indent**: `paddingLeft: ${12 + task.level * 20}px`
- **Overflow visible** for dropdowns to escape container
- **Dynamic z-index** for dropdowns (`z-[1000]`)

### 6. Gantt Timeline
- **Grid**: Days with dates (DD.MM) and weekdays (пн, вт, ср...)
- **Bars**: Positioned by `daysFromStart * DAY_WIDTH`
- **Height**: `ROW_HEIGHT` per task (aligned with sidebar)
- **Deadline column**: purple highlight across header and grid
- **Epic Task Bars**: 
  - Full bar height, darker style (`bg-brand-black/80`)
  - White text, group color border
- **Subtask Bars**: 
  - Yellow (`bg-brand-yellow`) or red (critical path)
  - Progress bar overlay showing completion percentage
- **Segment labels**: Task name repeats on every working segment
- **Progress Visualization** (NEW):
  - Darker yellow section showing completed portion
  - Percentage label on bar

### 6.5. Resource Load (Heatmap)
- **Daily hours** shown per resource and day
- **Distribution**: hours are allocated by task work, units, and resource calendars
- **Overflow**: extra hours shift to следующий рабочий день

### 7. Dependency Lines (SVG Overlay)
- **Status**: временно отключены (линии и стрелки будут возвращены позже)
- **Type**: Smooth Cubic Bezier S-curves
- **Path**: `M start C cp1 cp2 end`
- **Control Points (70/30 Logic)**:
  - CP1: `(startX + distance * 0.7, startY)` - pulls 70% right from start
  - CP2: `(startX + distance * 0.3, endY)` - pulls 30% right from end
  - **Result**: Creates smooth, professional S-curve connectors
- **Style**: 
  - Regular: `stroke="#9CA3AF"`, `strokeWidth="2"`
  - Critical: `stroke="#EF4444"`, `strokeWidth="3"`, animated pulse
  - Arrowhead markers for both types
- **Z-index**: 1 (below sticky elements, prevents overlap on scroll)
- **Dynamic**: Automatically redraws when tasks move or durations change
- **Critical Path Highlight**: Red color for dependencies between critical tasks

### 8. Inline Editing (UX-focused)
- **Task Name**: 
  - Click → Input with `border-b-2 border-brand-yellow`
  - Auto-focus, press Enter or click away to save
  - Validation: No empty names allowed
  - Bold text for parent tasks
- **Duration (3 methods for leaf tasks)**: 
  1. **Click text** → Number input with yellow border
  2. **`+` button**: Small square (w-6 h-6), `bg-brand-yellow`, increases by 1 day
  3. **`-` button**: Small square (w-6 h-6), `bg-brand-yellow`, decreases by 1 day (min: 1)
  - All methods trigger immediate CPM recalculation
  - Parent tasks: Duration display only (read-only, auto-calculated)
- **Progress** (NEW): Click percentage to edit inline
- **Project Name**: Click header title to edit (same inline pattern)
- **Group Name**: Click to edit with inline input
- **Group Color**: Click color square to open color picker

### 9. CRUD Operations
- **Add Task**: 
  - "+ Добавить задачу" button in group header
  - **InsertTaskLine** - hover between tasks to insert at specific position
  - Context menu for choosing task type (task/epic)
- **Add Subtask**: "+ Sub" button on epic hover
- **Add Group**: "+ Добавить группу" button in header
- **Delete Task**: Trash icon on hover (absolute positioned, doesn't affect layout)
  - Popup confirmation required
  - For parent tasks: Choose cascade delete or make children root tasks
  - Automatic cleanup of dependencies
- **Dependencies** (ENHANCED): 
  - "⚡ Dep: N (TYPE)" button
  - Shows dependency type (FS, SS, FF, SF)
  - Click opens dropdown with:
    - Checkbox list of available predecessors
    - Type selector per dependency
    - Lag/Lead input field
  - Cycle detection prevents invalid dependencies
  - Immediate CPM recalculation on change
- **Constraints** (NEW):
  - "📅 TYPE" button shows current constraint
  - Click opens dropdown with type selector and calendar

### 10. Date System & Calendar Pickers
- **Project Start Date**: 
  - Custom calendar dropdown (portal), `bg-brand-yellow` theme, позиционирование по `getBoundingClientRect + scrollX/Y`
  - Format: YY.MM.DD (e.g., 26.01.15)
  - Click to open calendar, select date triggers full CPM recalculation
  - Text color: `text-brand-black` (#000000)
- **Project Deadline (Auto-calculated)**: 
  - **Logic**: `useMemo()` finds the latest task completion date
  - Formula: `max(task.startDate + task.duration)` across all tasks
  - **Visual**: Red background (`bg-red-500`), same format as start date
  - **Dynamic**: Updates automatically when tasks shift
  - Text color: `text-brand-black` (#000000)
- **Constraint Date Calendar** (NEW):
  - Calendar popup (portal) с Brandbook-цветами, позиционирование по `getBoundingClientRect + scrollX/Y`
  - Only shown when constraint type requires a date
- **Gantt Header Dates**:
  - Format: DD.MM (e.g., 15.01) + weekday (пн, вт, ср, чт, пт, сб, вс)
  - Starts from project start date
  - At least 14 days visible, scrollable horizontally

---

## 🎨 UI/UX Summary (MVP)

- **Row height 72px** with **yellow/white** background for Epics vs Subtasks
- **Strict 2-level hierarchy** (Epic → Subtask only)
- **Dependency lines**: temporarily disabled (will be restored later)
- **Все попапы (Dep/ASAP/Календарь/Сотрудник) рендерятся через portal в `document.body`**  
  Позиционирование идёт от `trigger.getBoundingClientRect()` с учетом `window.scrollX/Y`.
- **Interactive progress bars** in sidebar and on Gantt bars
- **Layout**: sticky header + sticky task sidebar, synchronized scroll

## 📁 File Structure

```
gantt-bb/
├── src/app/
│   ├── page.tsx          # Main Gantt component (all logic ~2600 lines)
│   ├── layout.tsx        # Root layout
│   └── globals.css       # Tailwind + brand CSS variables
├── public/
│   └── logo-bb.png       # Business Booster logo
├── Brandbook/
│   ├── colors.txt        # Brand color definitions
│   ├── brandBB.txt       # Brand guidelines
│   └── Logo BB on white bg.png
├── research/
│   ├── Диаграмма Ганта_ Практическое Руководство.txt
│   ├── Исследование инструментов управления проектами..txt
│   └── Исследование ПО для управления проектами.txt
├── tailwind.config.ts    # Tailwind theme with brand colors
└── package.json
```

---

## 🔧 Key Implementation Details

### State Management
- **Groups**: `useState<Group[]>` - group definitions
- **Tasks**: `useState<Task[]>` - raw task data with hierarchy
- **Calculated Tasks**: `useMemo(() => calculateSchedule(...))` - with CPM dates and parent durations
- **Visible Tasks**: `useMemo()` - filters out children of collapsed parents
- **Project Start**: `useState<Date>` - editable via calendar
- **Project Deadline**: `useMemo()` - auto-calculated from tasks
- **Drag State** (NEW): `draggedTask`, `dropTarget` for drag-and-drop
- **Dropdown States**: `dependencyDropdownOpen`, `constraintDropdownOpen` for popup management

### Reactivity
All changes trigger automatic recalculation:
- Duration change → CPM recalculates all dependent tasks → Parent durations update → Gantt updates
- Start date change → All tasks reposition → Dependencies redraw
- Add/remove task → Hierarchy updates → Parent tasks recalculate
- Collapse/expand → Visibility filters update
- Dependency type/lag change → CPM recalculates affected tasks
- Constraint change → CPM applies constraint to task scheduling
- Drag-and-drop → Order, parent, group updates + CPM recalculation
- Progress change → Visual update on Gantt bars
- Real-time updates with no manual "Apply" button

### Hierarchy Logic
- **2-Level Maximum**: Enforced in `moveTask` and UI (subtask button only on epics)
- **Parent Duration**: Auto-calculated from children's earliest start to latest finish
- **Visibility**: Recursive filtering - collapsed parents hide all descendants
- **Delete with Children**: 
  - Cascade: Removes task and all descendants recursively
  - Make Root: Removes task, promotes children to root level (level=0, parentId=null)
- **Cycle Prevention**: DFS check before adding dependencies

### Z-Index Hierarchy
```
z-index: 1000 ← Все портальные окна (Dep/ASAP/календари/сотрудник)
z-index: 100  ← Sidebar with open dropdown
z-index: 30   ← Sticky header "Задачи"
z-index: 20   ← Sticky task cards (normal state)
z-index: 10   ← Group headers (sticky)
z-index: 10   ← Task bars (Gantt)
z-index: 1    ← Dependency lines (SVG)
```

---

## 💾 Persistence

- **Current storage**: in-memory state (`tasks` array)
- **Ready for DB**: structure and recalculation flow prepared for future API integration

## 🎨 Visual Design

### Header Layout (80px height)
- **Logo**: 100x100px (Business Booster logo) - top-left
- **Project Name**: Editable text field, bold, `text-brand-black`
- **Start Date**: Yellow block (`bg-brand-yellow`), calendar picker, format YY.MM.DD
- **Deadline**: Red block (`bg-red-500`), auto-calculated, format YY.MM.DD
- **All header text**: `text-brand-black` (#000000) for maximum contrast

### Sidebar Design
- **Background**: White (`bg-white`) for subtasks, **Yellow tint** (`bg-yellow-50`) for epics
- **Task Cards**: 
  - Fixed height: `${ROW_HEIGHT}px` (72px) for perfect alignment
  - Border: `border-brand-gray` (#E5E7EB)
  - **Epic border accent**: Left border with group color
  - Status indicators: Emoji (📝 todo, ⚙️ in-progress, ✅ done)
  - Duration controls: Compact yellow buttons (w-6 h-6, `bg-brand-yellow`)
  - **Compact Labels** (space-saving):
    - "CP" instead of "Критический путь"
    - "Dep: X (FS)" with dependency type
    - "+ Sub" instead of "+ Подзадача"
  - Typography: `text-[10px]` for labels, `text-xs` for controls, `text-sm` for task names
  - Layout: Clean multi-row structure (name → duration → progress → status/deps)
  - **Drag handle**: GripVertical icon on hover
  - No overlapping elements (delete button absolute positioned)

### Timeline/Gantt Grid
- **Dates**: DD.MM format with 2-letter weekdays (пн, вт, ср, чт, пт, сб, вс)
- **Vertical grid lines**: `border-brand-gray` (#E5E7EB)
- **Task Bars**: 
  - **Regular tasks**: `bg-brand-yellow` (#FFD200)
  - **Critical tasks**: `bg-red-500` (#EF4444) with red ring and "CP" badge
  - **Epic tasks**: `bg-brand-black/80` with white text
  - Text: `text-brand-black` (#000000)
  - Shape: Rounded corners (`rounded`)
  - Height: 24px (centered in 72px row)
  - Tooltip: Shows float time on hover
  - **Progress overlay**: Darker section showing completion

### Critical Path Visualization
- **Task Bars**: Red background (`bg-red-500`) with red ring shadow (`ring-2 ring-red-600/30`)
- **"CP" Badge**: Small white text badge inside red task bar (right side)
- **Task Card Badge**: Red pulsing dot (1.5x1.5px, `animate-pulse`) + "CP" label (text-[10px])
- **Dependency Lines**: временно отключены
- **Tooltips**: "CP: Float = 0" on hover over critical task bars
- **Float Display**: Shows slack time in days for non-critical tasks
- **Header Stats Panel**: 
  - Label: "CP:" (shortened from "Критический путь:")
  - Critical tasks count (N из M задач)
  - Project length in days
  - Percentage of critical tasks
  - Red accent theme (`bg-red-50`, `border-red-200`)

### Dependency Lines
- **Status**: временно отключены
- **Regular**: #9CA3AF (darker gray), 2px width
- **Critical**: #EF4444 (red), 3px width, animated pulse
- **Style**: Smooth Bezier S-curves with 70/30 control point logic
- **Arrowheads**: Color-matched triangular markers (gray or red)
- **Behavior**: Non-interactive (`pointer-events-none`), layer below task bars

---

## 🚀 Development Commands

```bash
npm run dev -- --hostname localhost   # Start dev server (port 3000)
npm run build                         # Production build
npm run start                         # Production server
npm run lint                          # ESLint check
```

---

## 📌 Notes for Next AI Session

### Critical Architecture Points
1. **No external state management** - all in React state + useMemo (keeps it simple)
2. **No backend** - pure frontend (ready for API integration when needed)
3. **Tailwind v4** - uses `@theme inline` in `globals.css`, not traditional `tailwind.config.ts`
4. **Brand colors** - ALWAYS reference `Brandbook/colors.txt` as source of truth

### Technical Constraints
5. **CPM is non-negotiable** - any scheduling logic MUST maintain Forward/Backward Pass algorithm
6. **Sticky positioning** - essential for UX, be very careful with z-index changes
7. **70/30 Bezier logic** - do not change control points without visual testing
8. **Text color in header blocks** - MUST be `text-brand-black` (#000000), not white
9. **2-level hierarchy limit** - NEVER allow nesting deeper than Epic → Subtask
10. **Dynamic z-index** - popups must have z-[1000] and parent z-index:100 when open
11. **DnD safety** - все интерактивные элементы в попапах должны останавливать `onMouseDown`

### UX Principles
12. **All text in Russian** - UI labels, months, weekdays (пн, вт, etc.)
13. **Inline editing everywhere** - no modal dialogs, edit in place
14. **Immediate reactivity** - no "Save" or "Apply" buttons, changes instant
15. **Professional "airy" design** - white backgrounds, clean spacing, minimal borders
16. **Compact labels** - Shortened UI text for space efficiency ("CP", "Dep", "Sub")
17. **Fixed-height rows** - 72px task cards perfectly align with Gantt bars
18. **No layout overlap** - Absolute positioning for hover elements (delete button)
19. **Context menus** - Right-click and long-press support for mobile

### Color Usage Summary
- **Yellow (#FFD200)**: Buttons, accents, task bars, start date background, epic sidebar tint
- **Black (#000000)**: ALL text (high contrast for readability)
- **Gray (#E5E7EB)**: Borders, grid lines, subtle separators
- **Darker Gray (#9CA3AF)**: Dependency lines (when enabled)
- **Red (#EF4444 via `bg-red-500`)**: Critical path, deadline block
- **Blue (#3B82F6)**: Constraint dropdowns, drag-and-drop indicators

### Known Working Features
✅ CPM auto-scheduling with topological sort
✅ **Full Critical Path Method (Forward + Backward Pass)**
✅ **Critical path detection and visualization**
✅ **Float/Slack calculation for all tasks**
✅ **Compact UI labels** ("CP", "Dep", "Sub" for space efficiency)
✅ **Clean multi-row task card layout** (no overlapping, 72px height)
✅ **Groups/Swimlanes with collapse/expand**
✅ **Task hierarchy (Epic → Subtask, 2-level limit)**
✅ **Auto-calculated parent task durations**
✅ **CRUD operations (add, delete, edit)**
✅ **Dependency management with cycle detection**
✅ **Cascade delete or promote children**
✅ Inline name editing (tasks + project name + groups)
✅ Inline duration editing (+/- buttons + click-to-input)
⚠️ Dependency lines temporarily disabled (will return)
✅ **Critical path highlighting (red bars, badges)**
✅ Calendar picker for project start date
✅ Automatic deadline calculation
✅ Responsive Gantt grid with real dates
✅ Sticky sidebar with proper z-index layering
✅ **Critical path statistics panel in header**
✅ **Drag-and-drop task reordering** (NEW)
✅ **Drag-and-drop parent/group change** (NEW)
✅ **InsertTaskLine for precise task insertion** (NEW)
✅ **Multiple dependency types (FS, SS, FF, SF)** (NEW)
✅ **Lag/Lead time in dependencies** (NEW)
✅ **Date constraints (ASAP, ALAP, SNET, SNLT, FNET, FNLT, MSO, MFO)** (NEW)
✅ **Progress tracking with visual progress bars** (NEW)
✅ **Epic visual distinction (yellow background, folder icon)** (NEW)
✅ **Dynamic z-index for dropdown visibility** (NEW)
✅ **Group date range labels in Gantt headers** (NEW)
✅ **Deadline column highlight in Gantt grid** (NEW)
✅ **Gantt segment breaks via drag** (NEW)
✅ **Task name repeats on each Gantt segment** (NEW)
✅ **Manual start date input (MSO) in task card** (NEW)
✅ **Resource load heatmap with hour distribution** (NEW)

---

## 🎯 Future Enhancement Ideas

- [x] ~~Critical path highlighting (red bars)~~ ✅ **IMPLEMENTED**
- [x] ~~Float/Slack calculation~~ ✅ **IMPLEMENTED**
- [x] ~~Backward Pass algorithm~~ ✅ **IMPLEMENTED**
- [x] ~~Add new task button~~ ✅ **IMPLEMENTED**
- [x] ~~Delete task functionality~~ ✅ **IMPLEMENTED**
- [x] ~~Task hierarchy (parent-child)~~ ✅ **IMPLEMENTED** (2-level limit)
- [x] ~~Groups/Swimlanes~~ ✅ **IMPLEMENTED**
- [x] ~~Dependency selector~~ ✅ **IMPLEMENTED**
- [x] ~~Drag-and-drop to reorder tasks~~ ✅ **IMPLEMENTED**
- [x] ~~Drag-and-drop to change task parent/group~~ ✅ **IMPLEMENTED**
- [x] ~~Lag/Lead in dependencies~~ ✅ **IMPLEMENTED**
- [x] ~~Different dependency types (SS, FF, SF)~~ ✅ **IMPLEMENTED**
- [x] ~~Date constraints~~ ✅ **IMPLEMENTED**
- [x] ~~Progress tracking~~ ✅ **IMPLEMENTED**
- [ ] Drag-and-drop task bars to change dates directly on timeline
- [ ] Export to PDF/Excel
- [ ] Backend API integration (save/load projects)
- [ ] Multi-user collaboration
- [ ] Resource allocation
- [ ] Baseline comparison (planned vs actual)
- [ ] Gantt bar resize handles for duration change
- [ ] Undo/Redo functionality
- [ ] Keyboard shortcuts

---

**Last Updated**: January 16, 2026  
**Project**: Business Booster 6.0 Gantt Chart  
**Status**: ✅ MVP COMPLETE

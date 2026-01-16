# Project Architecture: VibeCode Gantt (Business Booster)

## 📋 Project Overview

A professional Gantt chart project management tool with CPM (Critical Path Method) auto-scheduling, built for Business Booster branding.

---

## 🛠️ Tech Stack

- **Framework**: Next.js 16.1.2 (React 19, App Router, Turbopack)
- **Styling**: Tailwind CSS v4 (CSS-based configuration)
- **Icons**: Lucide React
- **Language**: TypeScript
- **Deployment**: Ready for Vercel/Next.js hosting

---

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
const ROW_HEIGHT = 64;           // Height of each task row (px)
const HEADER_HEIGHT = 80;        // Main app header height (px) - increased for logo
const TASK_NAME_WIDTH = 250;     // Sticky sidebar width (px)
const DAY_WIDTH = 100;           // Width of one day column (px)
const BAR_HEIGHT = 32;           // Height of task bar (px)
```

**Main Header**: 80px height (`h-20`) - accommodates logo (100x100px)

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

### Task Interface

```typescript
interface Task {
  id: string;                    // Unique identifier
  name: string;                  // Task name (editable)
  startDate: Date;               // Calculated by CPM
  duration: number;              // Days (editable for leaf tasks, auto for parents)
  dependencies: string[];        // Array of predecessor task IDs
  status: 'todo' | 'in-progress' | 'done';
  
  // Hierarchy fields
  groupId: string;               // ID of the group this task belongs to
  parentId: string | null;       // ID of parent task (null = root task)
  isParent: boolean;             // Has child tasks
  isCollapsed: boolean;          // Collapse state (for parent tasks)
  level: number;                 // Nesting level (0, 1, 2...)
  
  // Critical Path Method fields
  earlyStart?: Date;             // ES - earliest possible start
  earlyFinish?: Date;            // EF - earliest possible finish
  lateStart?: Date;              // LS - latest allowed start
  lateFinish?: Date;             // LF - latest allowed finish
  float?: number;                // Slack/Float time in days
  isCritical?: boolean;          // true if float = 0
}
```

---

## 🧮 Core Logic: CPM Auto-Scheduling

### Algorithm: Full CPM (Critical Path Method)

**Implementation**: `calculateSchedule(tasks: Task[], projectStartDate: Date)`

**Three-Phase Algorithm**:

#### 1. Forward Pass (Early Start/Early Finish)
**Logic**:
1. **No dependencies**: Task starts at `projectStartDate` (ASAP)
2. **With dependencies**: `ES = max(EF_predecessors)` (Finish-to-Start)
3. **Recursive calculation** with memoization for performance

**Formula**:
```
ES_successor = max(EF_predecessor1, EF_predecessor2, ...) + Lag
EF = ES + Duration
```

#### 2. Backward Pass (Late Start/Late Finish)
**Logic**:
1. **No successors**: Task's `LF = EF` (project end)
2. **With successors**: `LF = min(LS_successors)`
3. **Recursive calculation** from project end backwards

**Formula**:
```
LF = min(LS_successor1, LS_successor2, ...)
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
- Dependencies change

---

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
  - Collapse/expand button (ChevronDown/ChevronUp)
- **Z-index**: 10 (sticky, above tasks)
- **Behavior**: 
  - All tasks must belong to a group
  - Groups can be created, renamed, recolored
  - Collapsing hides all tasks in group

### 2. Task Hierarchy (Parent-Child)
- **Structure**: Unlimited nesting levels
- **Parent Tasks**:
  - Duration auto-calculated (from earliest child start to latest child end)
  - Cannot manually edit duration
  - Display: Bold text, darker bars (`bg-brand-black/80`)
  - Collapse/expand button to show/hide children
- **Child Tasks (Subtasks)**:
  - Created via "+ Подзадача" button (appears on hover)
  - Inherit groupId from parent
  - Manual duration control (+ / - buttons, inline edit)
  - Visual indent: `paddingLeft: ${16 + task.level * 20}px`
- **Visibility**: Hidden when parent is collapsed

### 3. Sticky Sidebar (250px)
- **Position**: `sticky left-0`
- **Z-index**: 20 (above SVG lines)
- **Structure**: Clean 3-row layout per task (fixed height: `ROW_HEIGHT = 64px`)

#### Task Card Layout (Compact Design)
**Top Row**:
- Toggle button (parent tasks only) + Status emoji + Task name (bold, truncate)

**Middle Row**:
- Duration controls: `[-] X дней [+]` inline
- Compact buttons (4x4px) for +/-
- Read-only display for parent tasks (auto-calculated duration)

**Bottom Row**:
- **CP badge**: Red pulsing dot + "CP" label (for critical tasks only)
- **Dep button**: "⚡ Dep: X" - shows first 3 chars of dependent task names
  - Click opens dropdown with checkboxes for managing dependencies
  - Cycle detection prevents invalid links
- **Sub button**: "+ Sub" (parent tasks only, appears on hover)

**Delete Button**: 
- Absolute positioned (right-1, top center)
- Appears on hover
- Triggers confirmation popup

**Key Design Principles**:
- No nested flex-in-flex layout issues
- Fixed height ensures perfect alignment with Gantt bars
- All labels use `text-[10px]` or `text-xs` for compactness
- Minimal gaps (`gap-0.5`, `mt-0.5`) for tight spacing
- Parent tasks: Bold name, darker bar color (`bg-brand-black/80`)
- Hierarchy indent: `paddingLeft: ${12 + task.level * 20}px`

### 2. Gantt Timeline
- **Grid**: Days with dates (DD.MM) and weekdays (пн, вт, ср...)
- **Bars**: Positioned by `daysFromStart * DAY_WIDTH`
- **Height**: `ROW_HEIGHT` per task (aligned with sidebar)
- **Parent Task Bars**: Dark style (`bg-brand-black/80`) with white text
- **Leaf Task Bars**: Yellow (`bg-brand-yellow`) or red (critical path)

### 3. Dependency Lines (SVG Overlay)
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

### 4. Inline Editing (UX-focused)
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
- **Project Name**: Click header title to edit (same inline pattern)
- **Group Name**: Click to edit with inline input
- **Group Color**: Click color square to open color picker

### 5. CRUD Operations
- **Add Task**: "+ Добавить задачу" button at bottom of list
- **Add Subtask**: "+ Sub" button on parent task hover (compact label)
- **Add Group**: "+ Добавить группу" button in header
- **Delete Task**: Trash icon on hover (absolute positioned, doesn't affect layout)
  - Popup confirmation required
  - For parent tasks: Choose cascade delete or make children root tasks
  - Automatic cleanup of dependencies
- **Dependencies**: 
  - "⚡ Dep: N" button (shortened from "Зависимости")
  - Shows abbreviated names of dependent tasks (first 3 chars, comma-separated)
  - Click opens dropdown with checkbox list
  - Cycle detection prevents invalid dependencies
  - Immediate CPM recalculation on change
  - Compact dropdown design (180px min-width, smaller padding)

### 6. Date System & Calendar Pickers
- **Project Start Date**: 
  - Custom calendar dropdown with `bg-brand-yellow` theme
  - Format: YY.MM.DD (e.g., 26.01.15)
  - Click to open calendar, select date triggers full CPM recalculation
  - Text color: `text-brand-black` (#000000)
- **Project Deadline (Auto-calculated)**: 
  - **Logic**: `useMemo()` finds the latest task completion date
  - Formula: `max(task.startDate + task.duration)` across all tasks
  - **Visual**: Red background (`bg-red-500`), same format as start date
  - **Dynamic**: Updates automatically when tasks shift
  - Text color: `text-brand-black` (#000000)
- **Gantt Header Dates**:
  - Format: DD.MM (e.g., 15.01) + weekday (пн, вт, ср, чт, пт, сб, вс)
  - Starts from project start date
  - At least 14 days visible, scrollable horizontally

---

## 📁 File Structure

```
gantt-bb/
├── src/app/
│   ├── page.tsx          # Main Gantt component (all logic)
│   ├── layout.tsx        # Root layout
│   └── globals.css       # Tailwind + brand CSS variables
├── public/
│   └── logo-bb.png       # Business Booster logo
├── Brandbook/
│   ├── colors.txt        # Brand color definitions
│   ├── brandBB.txt       # Brand guidelines
│   └── Logo BB on white bg.png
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

### Reactivity
All changes trigger automatic recalculation:
- Duration change → CPM recalculates all dependent tasks → Parent durations update → Gantt updates
- Start date change → All tasks reposition → Dependencies redraw
- Add/remove task → Hierarchy updates → Parent tasks recalculate
- Collapse/expand → Visibility filters update
- Real-time updates with no manual "Apply" button

### Hierarchy Logic
- **Parent Duration**: Auto-calculated from children's earliest start to latest finish
- **Visibility**: Recursive filtering - collapsed parents hide all descendants
- **Delete with Children**: 
  - Cascade: Removes task and all descendants recursively
  - Make Root: Removes task, promotes children to root level (level=0, parentId=null)
- **Cycle Prevention**: DFS check before adding dependencies

### Z-Index Hierarchy
```
z-index: 50  ← Calendar dropdown
z-index: 30  ← Sticky header "Задачи"
z-index: 20  ← Sticky task cards
z-index: 10  ← Group headers (sticky)
z-index: 10  ← Task bars (Gantt)
z-index: 1   ← Dependency lines (SVG)
```

---

## 🎨 Visual Design

### Header Layout (80px height)
- **Logo**: 100x100px (Business Booster logo) - top-left
- **Project Name**: Editable text field, bold, `text-brand-black`
- **Start Date**: Yellow block (`bg-brand-yellow`), calendar picker, format YY.MM.DD
- **Deadline**: Red block (`bg-red-500`), auto-calculated, format YY.MM.DD
- **All header text**: `text-brand-black` (#000000) for maximum contrast

### Sidebar Design
- **Background**: White (`bg-white`)
- **Task Cards**: 
  - Fixed height: `${ROW_HEIGHT}px` (64px) for perfect alignment
  - Border: `border-brand-gray` (#E5E7EB)
  - Status indicators: Emoji (📝 todo, ⚙️ in-progress, ✅ done)
  - Duration controls: Compact yellow buttons (4x4px, `bg-brand-yellow`) with mini icons
  - **Compact Labels** (space-saving):
    - "CP" instead of "Критический путь"
    - "Dep: X" instead of "Зависимости (X)"
    - "+ Sub" instead of "+ Подзадача"
  - Typography: `text-[10px]` for labels, `text-xs` for controls, `text-sm` for task names
  - Layout: Clean 3-row structure (name → duration → status/deps)
  - No overlapping elements (delete button absolute positioned)

### Timeline/Gantt Grid
- **Dates**: DD.MM format with 2-letter weekdays (пн, вт, ср, чт, пт, сб, вс)
- **Vertical grid lines**: `border-brand-gray` (#E5E7EB)
- **Task Bars**: 
  - **Regular tasks**: `bg-brand-yellow` (#FFD200)
  - **Critical tasks**: `bg-red-500` (#EF4444) with red ring and "CP" badge
  - Text: `text-brand-black` (#000000)
  - Shape: Rounded corners (`rounded`)
  - Height: 32px (centered in 64px row)
  - Tooltip: Shows float time on hover

### Critical Path Visualization
- **Task Bars**: Red background (`bg-red-500`) with red ring shadow (`ring-2 ring-red-600/30`)
- **"CP" Badge**: Small white text badge inside red task bar (right side)
- **Task Card Badge**: Red pulsing dot (1.5x1.5px, `animate-pulse`) + "CP" label (text-[10px])
- **Dependency Lines**: Red (`#EF4444`), thicker (3px), animated pulse
- **Tooltips**: "CP: Float = 0" on hover over critical task bars
- **Float Display**: Shows slack time in days for non-critical tasks (bottom row of card)
- **Header Stats Panel**: 
  - Label: "CP:" (shortened from "Критический путь:")
  - Critical tasks count (N из M задач)
  - Project length in days
  - Percentage of critical tasks
  - Red accent theme (`bg-red-50`, `border-red-200`)
  - Compact text sizing (`text-xs`)

### Dependency Lines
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
5. **CPM is non-negotiable** - any scheduling logic MUST maintain Forward Pass algorithm
6. **Sticky positioning** - essential for UX, be very careful with z-index changes
7. **70/30 Bezier logic** - do not change control points without visual testing
8. **Text color in header blocks** - MUST be `text-brand-black` (#000000), not white

### UX Principles
9. **All text in Russian** - UI labels, months, weekdays (пн, вт, etc.)
10. **Inline editing everywhere** - no modal dialogs, edit in place
11. **Immediate reactivity** - no "Save" or "Apply" buttons, changes instant
12. **Professional "airy" design** - white backgrounds, clean spacing, minimal borders
13. **Compact labels** - Shortened UI text for space efficiency ("CP", "Dep", "Sub")
14. **Fixed-height rows** - 64px task cards perfectly align with Gantt bars
15. **No layout overlap** - Absolute positioning for hover elements (delete button)

### Color Usage Summary
- **Yellow (#FFD200)**: Buttons, accents, task bars, start date background
- **Black (#000000)**: ALL text (high contrast for readability)
- **Gray (#E5E7EB)**: Borders, grid lines, subtle separators
- **Darker Gray (#9CA3AF)**: Dependency lines (for visibility)
- **Red (#EF4444 via `bg-red-500`)**: Deadline block only

### Known Working Features
✅ CPM auto-scheduling with topological sort
✅ **Full Critical Path Method (Forward + Backward Pass)**
✅ **Critical path detection and visualization**
✅ **Float/Slack calculation for all tasks**
✅ **Compact UI labels** ("CP", "Dep", "Sub" for space efficiency)
✅ **Clean 3-row task card layout** (no overlapping, fixed height)
✅ **Groups/Swimlanes with collapse/expand**
✅ **Task hierarchy (parent-child, unlimited levels)**
✅ **Auto-calculated parent task durations**
✅ **CRUD operations (add, delete, edit)**
✅ **Dependency management with cycle detection**
✅ **Cascade delete or promote children**
✅ Inline name editing (tasks + project name + groups)
✅ Inline duration editing (+/- buttons + click-to-input)
✅ Smooth S-curve dependency lines with arrows
✅ **Critical path highlighting (red bars, lines, badges)**
✅ Calendar picker for project start date
✅ Automatic deadline calculation
✅ Responsive Gantt grid with real dates
✅ Sticky sidebar with proper z-index layering
✅ **Critical path statistics panel in header** (with "CP:" label)

---

## 🎯 Future Enhancement Ideas

- [x] ~~Critical path highlighting (red bars)~~ ✅ **IMPLEMENTED**
- [x] ~~Float/Slack calculation~~ ✅ **IMPLEMENTED**
- [x] ~~Backward Pass algorithm~~ ✅ **IMPLEMENTED**
- [x] ~~Add new task button~~ ✅ **IMPLEMENTED**
- [x] ~~Delete task functionality~~ ✅ **IMPLEMENTED**
- [x] ~~Task hierarchy (parent-child)~~ ✅ **IMPLEMENTED**
- [x] ~~Groups/Swimlanes~~ ✅ **IMPLEMENTED**
- [x] ~~Dependency selector~~ ✅ **IMPLEMENTED**
- [ ] Drag-and-drop task bars to change dates
- [ ] Drag-and-drop to reorder tasks
- [ ] Drag-and-drop to change task parent/group
- [ ] Export to PDF/Excel
- [ ] Backend API integration (save/load projects)
- [ ] Multi-user collaboration
- [ ] Resource allocation
- [ ] Baseline comparison (planned vs actual)
- [ ] Lag/Lead in dependencies
- [ ] Different dependency types (SS, FF, SF)

---

**Last Updated**: January 16, 2026  
**Project**: Business Booster Gantt Chart  
**Status**: ✅ Full-Featured MVP with CPM, Hierarchy, Groups & Compact UI

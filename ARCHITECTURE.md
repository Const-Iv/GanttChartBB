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

---

## 📐 Layout Constants

```typescript
const ROW_HEIGHT = 64;           // Height of each task row (px)
const HEADER_HEIGHT = 48;        // Timeline header height (px)
const TASK_NAME_WIDTH = 250;     // Sticky sidebar width (px)
const DAY_WIDTH = 100;           // Width of one day column (px)
const BAR_HEIGHT = 32;           // Height of task bar (px)
```

**Header**: 80px height (`h-20`)

---

## 📊 Data Structure

### Task Interface

```typescript
interface Task {
  id: string;                    // Unique identifier
  name: string;                  // Task name (editable)
  startDate: Date;               // Calculated by CPM
  duration: number;              // Days (editable: +/- buttons, click-to-edit)
  dependencies: string[];        // Array of predecessor task IDs
  status: 'todo' | 'in-progress' | 'done';
}
```

---

## 🧮 Core Logic: CPM Auto-Scheduling

### Algorithm: Forward Pass (Early Start/Early Finish)

**Implementation**: `calculateSchedule(tasks: Task[], projectStartDate: Date)`

**Logic**:
1. **No dependencies**: Task starts at `projectStartDate` (ASAP)
2. **With dependencies**: `ES = max(EF_predecessors)` (Finish-to-Start)
3. **Recursive calculation** with memoization for performance
4. **Auto-updates** when:
   - Task duration changes (+/- buttons, manual input)
   - Project start date changes (calendar picker)
   - Dependencies are present

**Formula**:
```
ES_successor = max(EF_predecessor1, EF_predecessor2, ...) + Lag
EF = ES + Duration
```

---

## 🎯 UI Features

### 1. Sticky Sidebar (250px)
- **Position**: `sticky left-0`
- **Z-index**: 20 (above SVG lines)
- **Content**: Task cards with inline editing

### 2. Gantt Timeline
- **Grid**: Days with dates (DD.MM) and weekdays (пн, вт, ср...)
- **Bars**: Positioned by `daysFromStart * DAY_WIDTH`
- **Height**: `ROW_HEIGHT` per task (aligned with sidebar)

### 3. Dependency Lines (SVG Overlay)
- **Type**: Smooth Cubic Bezier S-curves
- **Path**: `M start C cp1 cp2 end`
- **Control Points**:
  - CP1: `(startX + distance * 0.7, startY)` - horizontal pull right
  - CP2: `(startX + distance * 0.3, endY)` - horizontal pull left
- **Style**: `stroke="#9CA3AF"`, `strokeWidth="2"`, arrowhead marker
- **Z-index**: 1 (below sticky elements)

### 4. Inline Editing
- **Task Name**: Click → Input with `border-b-2 border-brand-yellow`
- **Duration**: 
  - Click text → Number input
  - `+` button: increase by 1 day
  - `-` button: decrease by 1 day (min: 1)
- **Validation**: No empty names, min duration = 1

### 5. Date Pickers
- **Project Start**: Custom calendar dropdown (yellow theme)
- **Deadline**: Auto-calculated from last task end date (red theme)
- **Format**: YY.MM.DD (e.g., 26.01.15)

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
- **Tasks**: `useState<Task[]>` - raw task data
- **Calculated Tasks**: `useMemo(() => calculateSchedule(...))` - with CPM dates
- **Project Start**: `useState<Date>` - editable via calendar
- **Project Deadline**: `useMemo()` - auto-calculated from tasks

### Reactivity
All changes trigger automatic recalculation:
- Duration change → CPM recalculates all dependent tasks → Gantt updates
- Start date change → All tasks reposition → Dependencies redraw
- Real-time updates with no manual "Apply" button

### Z-Index Hierarchy
```
z-index: 50  ← Calendar dropdown
z-index: 30  ← Sticky header "Задачи"
z-index: 20  ← Sticky task cards
z-index: 10  ← Task bars (Gantt)
z-index: 1   ← Dependency lines (SVG)
```

---

## 🎨 Visual Design

- **Header**: Logo (100x100) + Editable project name + Start date + Deadline
- **Sidebar**: White background, task cards with status indicators (● ○ ✓)
- **Timeline**: Dates with weekdays, vertical grid lines
- **Bars**: Yellow (#FFD200), rounded, with duration label
- **Lines**: Gray (#9CA3AF), smooth curves with arrows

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

1. **No external state management** - all in React state + useMemo
2. **No backend** - pure frontend (ready for API integration)
3. **Tailwind v4** - uses `@theme inline` in CSS, not traditional config
4. **Brand colors** - always reference `Brandbook/colors.txt`
5. **CPM is critical** - any scheduling logic must maintain Forward Pass algorithm
6. **Sticky positioning** - essential for UX, careful with z-index changes
7. **All text in Russian** - UI labels, months, weekdays

---

## 🎯 Future Enhancement Ideas

- [ ] Add new task button
- [ ] Delete task functionality
- [ ] Drag-and-drop task bars to change dates
- [ ] Export to PDF/Excel
- [ ] Backend API integration (save/load projects)
- [ ] Multi-user collaboration
- [ ] Resource allocation
- [ ] Baseline comparison (planned vs actual)
- [ ] Critical path highlighting (red bars)

---

**Last Updated**: January 2026  
**Project**: Business Booster Gantt Chart  
**Status**: ✅ Core MVP Complete

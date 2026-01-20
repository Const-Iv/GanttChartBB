#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const normalizeTextValue = (value) => value.trim().replace(/\s+/g, " ");
const normalizeHeaderCell = (value) =>
  normalizeTextValue(value).toLowerCase().replace(/[^a-zа-я0-9]+/g, " ");

const detectCsvDelimiter = (line) => {
  const counts = [
    { char: ";", count: (line.match(/;/g) || []).length },
    { char: ",", count: (line.match(/,/g) || []).length },
    { char: "\t", count: (line.match(/\t/g) || []).length },
  ];
  return counts.sort((a, b) => b.count - a.count)[0].char;
};

const parseCsvLine = (line, delimiter) => {
  const result = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === "\"") {
      if (inQuotes && line[i + 1] === "\"") {
        current += "\"";
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      result.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  result.push(current);
  return result;
};

const parseCsvText = (text) => {
  const cleanedText = text.replace(/\uFEFF/g, "");
  const rawLines = cleanedText.split(/\r?\n/);
  const lines = [];
  let currentLine = "";
  let inQuotes = false;
  rawLines.forEach((rawLine) => {
    if (currentLine.length > 0) {
      currentLine += "\n";
    }
    currentLine += rawLine;
    for (let i = 0; i < rawLine.length; i += 1) {
      const char = rawLine[i];
      if (char === "\"") {
        if (inQuotes && rawLine[i + 1] === "\"") {
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      }
    }
    if (!inQuotes) {
      if (currentLine.trim().length > 0) {
        lines.push(currentLine);
      }
      currentLine = "";
    }
  });
  if (currentLine.trim().length > 0) {
    lines.push(currentLine);
  }
  if (lines.length === 0) return [];
  const delimiter = detectCsvDelimiter(lines[0]);
  return lines.map((line) => parseCsvLine(line, delimiter));
};

const normalizeGroupName = (value) => {
  const normalized = normalizeTextValue(value);
  if (!normalized) return normalized;
  if (/^ст\.?\s*1$/i.test(normalized)) return normalized;
  const hasStage = /ст\.?\s*1/i.test(normalized);
  const courseMatch = normalized.match(/(^|\s)[кk]\s*(\d+(?:\.\d+)?)/i);
  if (!hasStage || !courseMatch) return normalized;
  const withoutStage = normalizeTextValue(normalized.replace(/ст\.?\s*1/gi, ""));
  const replaced = withoutStage.replace(
    /(^|\s)[кk]\s*(\d+(?:\.\d+)?)/i,
    (match, prefix, number) => `${prefix}Курс ${number}`
  );
  return normalizeTextValue(replaced);
};

const buildMap = (rows) => {
  const result = {};
  const duplicates = [];
  rows.forEach((row, index) => {
    const taskName = normalizeTextValue(row[0] || "");
    const groupName = normalizeTextValue(row[1] || "");
    if (!taskName || !groupName) return;
    const normalizedGroup = normalizeGroupName(groupName);
    if (result[taskName] && result[taskName] !== normalizedGroup) {
      duplicates.push({
        row: index + 1,
        taskName,
        previous: result[taskName],
        next: normalizedGroup,
      });
    }
    result[taskName] = normalizedGroup;
  });
  return { result, duplicates };
};

const resolveOutputPath = (customPath) => {
  if (customPath) return path.resolve(customPath);
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(scriptDir, "../src/lib/taskGroupMap.json");
};

const main = async () => {
  const [inputPath, outputPath] = process.argv.slice(2);
  if (!inputPath) {
    console.error("Usage: node scripts/build-task-group-map.mjs <inputCsv> [outputJson]");
    process.exit(1);
  }
  const csvText = await readFile(path.resolve(inputPath), "utf8");
  const rows = parseCsvText(csvText);
  if (rows.length === 0) {
    console.error("CSV is empty.");
    process.exit(1);
  }
  const headerRow = rows[0].map((cell) => normalizeHeaderCell(cell));
  const hasHeader = headerRow.some((cell) => ["задача", "task"].includes(cell)) &&
    headerRow.some((cell) => ["группа", "group"].includes(cell));
  const dataRows = hasHeader ? rows.slice(1) : rows;
  const { result, duplicates } = buildMap(dataRows);
  const sortedKeys = Object.keys(result).sort((a, b) => a.localeCompare(b, "ru"));
  const sortedMap = {};
  sortedKeys.forEach((key) => {
    sortedMap[key] = result[key];
  });
  const output = JSON.stringify(sortedMap, null, 2) + "\n";
  const outputFile = resolveOutputPath(outputPath);
  await writeFile(outputFile, output, "utf8");
  console.info(`Saved ${sortedKeys.length} task mappings to ${outputFile}`);
  if (duplicates.length > 0) {
    console.info("Duplicate task names with different groups:");
    duplicates.forEach((item) => {
      console.info(
        `- row ${item.row}: "${item.taskName}" → "${item.previous}" -> "${item.next}"`
      );
    });
  }
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

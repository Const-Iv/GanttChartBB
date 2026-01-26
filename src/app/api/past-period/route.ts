import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";

export const dynamic = "force-static";
export const revalidate = false;

const DATASET_DIR = path.resolve(process.cwd(), "Dataset");

const ANALYSIS_MD_FILENAME = "Анализ прогресса и бюджета BUSINESS BOOSTER 6.0 .md";
const TECH_WORKS_FILENAME = "ТЕХ. Список работ.csv";

const readUtf8 = (absolutePath: string) => fs.readFileSync(absolutePath, { encoding: "utf8" });

export async function GET() {
  try {
    const analysisPath = path.join(DATASET_DIR, ANALYSIS_MD_FILENAME);
    const techWorksPath = path.join(DATASET_DIR, TECH_WORKS_FILENAME);

    if (!fs.existsSync(analysisPath)) {
      return NextResponse.json(
        { error: `Dataset file not found: ${ANALYSIS_MD_FILENAME}` },
        { status: 404 }
      );
    }
    if (!fs.existsSync(techWorksPath)) {
      return NextResponse.json(
        { error: `Dataset file not found: ${TECH_WORKS_FILENAME}` },
        { status: 404 }
      );
    }

    const analysisMarkdown = readUtf8(analysisPath);
    const techWorksCsv = readUtf8(techWorksPath);

    return NextResponse.json({
      analysisMarkdown,
      techWorksCsv,
      meta: {
        datasetDir: DATASET_DIR,
        analysisFile: ANALYSIS_MD_FILENAME,
        techWorksFile: TECH_WORKS_FILENAME,
        source: "next-api",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to read past period dataset.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}


import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const EXPECTED_PROJECT_KNOWLEDGE = "{project-root}/.memory-bank";
export const EXPECTED_PROJECT_KNOWLEDGE_LINE =
  `project_knowledge: "${EXPECTED_PROJECT_KNOWLEDGE}"`;

export const syncBmadConfigContent = (content) => {
  const projectKnowledgePattern = /^project_knowledge:\s*"?([^"\r\n]+)"?[ \t]*$/m;
  const match = content.match(projectKnowledgePattern);

  if (!match) {
    throw new Error("BMAD config is missing the project_knowledge key.");
  }

  const updatedContent = content.replace(
    projectKnowledgePattern,
    EXPECTED_PROJECT_KNOWLEDGE_LINE,
  );

  return {
    changed: updatedContent !== content,
    content: updatedContent,
  };
};

export const syncBmadConfigFile = (repoRoot) => {
  const configPath = path.join(repoRoot, "_bmad", "bmm", "config.yaml");

  if (!fs.existsSync(configPath)) {
    throw new Error(
      `BMAD config was not found at ${path.relative(repoRoot, configPath)}. Install BMAD first.`,
    );
  }

  const currentContent = fs.readFileSync(configPath, "utf8");
  const result = syncBmadConfigContent(currentContent);

  if (result.changed) {
    fs.writeFileSync(configPath, result.content, "utf8");
  }

  return {
    ...result,
    configPath,
  };
};

const main = () => {
  const scriptPath = fileURLToPath(import.meta.url);
  const repoRoot = path.resolve(path.dirname(scriptPath), "..");
  const result = syncBmadConfigFile(repoRoot);
  const relativeConfigPath = path.relative(repoRoot, result.configPath);

  if (result.changed) {
    console.log(
      `[bmad-sync] Updated ${relativeConfigPath} to use ${EXPECTED_PROJECT_KNOWLEDGE_LINE}.`,
    );
    return;
  }

  console.log(
    `[bmad-sync] ${relativeConfigPath} already uses ${EXPECTED_PROJECT_KNOWLEDGE_LINE}.`,
  );
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[bmad-sync] ${message}`);
    process.exitCode = 1;
  }
}

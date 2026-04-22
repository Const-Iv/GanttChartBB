import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const EXPECTED_PROJECT_KNOWLEDGE = "{project-root}/.memory-bank";
export const EXPECTED_PROJECT_KNOWLEDGE_LINE =
  `project_knowledge: "${EXPECTED_PROJECT_KNOWLEDGE}"`;
export const CODEX_SKILLS_DIR = path.join(".agents", "skills");
export const LEGACY_CLAUDE_SKILLS_DIR = path.join(".claude", "skills");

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

export const syncCodexSkillsFromClaude = (repoRoot) => {
  const sourcePath = path.join(repoRoot, LEGACY_CLAUDE_SKILLS_DIR);
  const targetPath = path.join(repoRoot, CODEX_SKILLS_DIR);

  if (!fs.existsSync(sourcePath)) {
    return {
      changed: false,
      sourcePath,
      targetPath,
    };
  }

  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.rmSync(targetPath, { recursive: true, force: true });
  fs.cpSync(sourcePath, targetPath, { recursive: true });
  fs.rmSync(sourcePath, { recursive: true, force: true });

  return {
    changed: true,
    sourcePath,
    targetPath,
  };
};

const main = () => {
  const scriptPath = fileURLToPath(import.meta.url);
  const repoRoot = path.resolve(path.dirname(scriptPath), "..");
  const configResult = syncBmadConfigFile(repoRoot);
  const skillsResult = syncCodexSkillsFromClaude(repoRoot);
  const relativeConfigPath = path.relative(repoRoot, configResult.configPath);

  if (configResult.changed) {
    console.log(
      `[bmad-sync] Updated ${relativeConfigPath} to use ${EXPECTED_PROJECT_KNOWLEDGE_LINE}.`,
    );
  } else {
    console.log(
      `[bmad-sync] ${relativeConfigPath} already uses ${EXPECTED_PROJECT_KNOWLEDGE_LINE}.`,
    );
  }

  if (skillsResult.changed) {
    console.log(
      `[bmad-sync] Migrated ${LEGACY_CLAUDE_SKILLS_DIR} to ${CODEX_SKILLS_DIR}.`,
    );
  } else {
    console.log(
      `[bmad-sync] ${LEGACY_CLAUDE_SKILLS_DIR} is absent; ${CODEX_SKILLS_DIR} was left unchanged.`,
    );
  }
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

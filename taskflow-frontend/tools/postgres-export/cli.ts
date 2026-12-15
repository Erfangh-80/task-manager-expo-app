import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { Client } from "pg";

import { serializePersonalData } from "../../src/features/data-migration/backup-format";
import type { PersonalDataDocument } from "../../src/features/data-migration/backup-format";
import { exportPostgresUserData, type ReadOnlyPostgresClient } from "./exporter";

export interface ExportCommandOptions {
  userId: string;
  outputPath: string;
}

export function parseExportCommandArgs(args: string[]): ExportCommandOptions {
  let userId: string | undefined;
  let outputPath: string | undefined;
  for (let index = 0; index < args.length; index += 1) {
    const flag = args[index];
    const value = args[index + 1];
    if (flag === "--user-id" && value) {
      userId = value;
      index += 1;
    } else if (flag === "--output" && value) {
      outputPath = value;
      index += 1;
    } else {
      throw new Error("Expected --user-id <UUID> and --output <new-file.json>");
    }
  }
  if (!userId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
    throw new Error("--user-id must be a UUID");
  }
  if (!outputPath) throw new Error("--output is required");
  return { userId, outputPath };
}

export async function writeNewPersonalExport(
  outputPath: string,
  document: PersonalDataDocument,
): Promise<string> {
  const resolvedPath = resolve(outputPath);
  await mkdir(dirname(resolvedPath), { recursive: true });
  // Never overwrite an existing export or backup file.
  await writeFile(resolvedPath, serializePersonalData(document), { encoding: "utf8", flag: "wx" });
  return resolvedPath;
}

export async function runPersonalExport(
  args: string[],
  connectionString: string | undefined,
): Promise<string> {
  const options = parseExportCommandArgs(args);
  if (!connectionString?.trim()) {
    throw new Error("Set TASKFLOW_EXPORT_DATABASE_URL to an explicitly supplied PostgreSQL connection string.");
  }

  const client = new Client({
    connectionString,
    application_name: "taskflow-personal-data-read-only-export",
    options: "-c default_transaction_read_only=on",
    connectionTimeoutMillis: 10_000,
    query_timeout: 30_000,
  });
  await client.connect();
  try {
    const document = await exportPostgresUserData(
      client as unknown as ReadOnlyPostgresClient,
      options.userId,
    );
    return await writeNewPersonalExport(options.outputPath, document);
  } finally {
    await client.end();
  }
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("tools/postgres-export/cli.ts")) {
  void runPersonalExport(process.argv.slice(2), process.env.TASKFLOW_EXPORT_DATABASE_URL)
    .then((outputPath) => {
      process.stdout.write(`Personal data export written to ${outputPath}\n`);
    })
    .catch(() => {
      process.stderr.write(
        "Personal data export failed. Confirm the read-only database connection, user UUID, and output path; no PostgreSQL data was changed.\n",
      );
      process.exitCode = 1;
    });
}

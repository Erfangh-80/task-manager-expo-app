import {
  parsePersonalDataJson,
  type PersonalDataDocument,
} from "../../src/features/data-migration/backup-format";

const validDocument: PersonalDataDocument = {
  format: "taskflow-personal-data",
  formatVersion: 1,
  exportType: "postgresql-migration",
  exportedAt: "2026-12-15T08:30:00.000Z",
  metadata: {
    source: "taskflow-cloud",
    recordCounts: {
      categories: 1,
      tasks: 2,
      activeTasks: 1,
      completedTasks: 1,
      trashedTasks: 1,
      taskCategoryLinks: 1,
      notificationInboxItems: 0,
      notificationPreferences: 1,
    },
  },
  preferences: {
    timezone: "Asia/Tehran",
    locale: null,
    themeMode: null,
    notifications: {
      taskRemindersEnabled: true,
      reminderTime: "09:00",
      createdAt: "2026-12-01T08:00:00.123456Z",
      updatedAt: "2026-12-01T08:00:00.123456Z",
    },
  },
  categories: [
    {
      id: "11111111-1111-4111-8111-111111111111",
      name: "Work",
      color: "#0F766E",
      createdAt: "2026-12-01T08:00:00.123456Z",
      updatedAt: "2026-12-01T08:00:00.123456Z",
    },
  ],
  tasks: [
    {
      id: "22222222-2222-4222-8222-222222222222",
      title: "Complete report",
      description: "Send it before noon",
      status: "DONE",
      priority: "HIGH",
      completedAt: "2026-12-12T08:00:00.654321Z",
      dueDate: "2026-12-12",
      createdAt: "2026-12-01T08:00:00.123456Z",
      updatedAt: "2026-12-12T08:00:00.654321Z",
      deletedAt: null,
    },
    {
      id: "33333333-3333-4333-8333-333333333333",
      title: "Trashed task",
      description: null,
      status: "TODO",
      priority: "LOW",
      completedAt: null,
      dueDate: null,
      createdAt: "2026-12-02T10:30:00.000000Z",
      updatedAt: "2026-12-03T10:30:00.000000Z",
      deletedAt: "2026-12-04T10:30:00.000000Z",
    },
  ],
  taskCategoryLinks: [
    {
      taskId: "22222222-2222-4222-8222-222222222222",
      categoryId: "11111111-1111-4111-8111-111111111111",
      createdAt: "2026-12-01T08:00:00.123456Z",
    },
  ],
  notificationInboxItems: [],
};

function serialize(document: unknown): string {
  return JSON.stringify(document);
}

describe("Personal Edition data format", () => {
  it("accepts a PostgreSQL migration and preserves DATE-only and microsecond timestamp strings", () => {
    const parsed = parsePersonalDataJson(serialize(validDocument));

    expect(parsed).toEqual(validDocument);
    expect(parsed.tasks[0]?.dueDate).toBe("2026-12-12");
    expect(parsed.tasks[0]?.completedAt).toBe("2026-12-12T08:00:00.654321Z");
    expect(parsed.categories[0]?.createdAt).toBe("2026-12-01T08:00:00.123456Z");
    expect(parsed.taskCategoryLinks[0]?.createdAt).toBe("2026-12-01T08:00:00.123456Z");
  });

  it("accepts the same versioned contract for a local backup", () => {
    const backup: PersonalDataDocument = {
      ...validDocument,
      exportType: "backup",
      metadata: { ...validDocument.metadata, source: "taskflow-personal" },
    };

    expect(parsePersonalDataJson(serialize(backup))).toEqual(backup);
  });

  it("rejects an unsupported format version and missing domain fields", () => {
    expect(() =>
      parsePersonalDataJson(serialize({ ...validDocument, formatVersion: 2 })),
    ).toThrow(/version/i);

    const { status: _status, ...taskWithoutStatus } = validDocument.tasks[0]!;
    const missingField = {
      ...validDocument,
      tasks: [taskWithoutStatus, validDocument.tasks[1]],
    };
    expect(() => parsePersonalDataJson(serialize(missingField))).toThrow(/task/i);
  });

  it("rejects duplicate record IDs and duplicate task-category links", () => {
    const duplicateCategory = {
      ...validDocument,
      categories: [...validDocument.categories, validDocument.categories[0]],
      metadata: {
        ...validDocument.metadata,
        recordCounts: { ...validDocument.metadata.recordCounts, categories: 2 },
      },
    };
    expect(() => parsePersonalDataJson(serialize(duplicateCategory))).toThrow(/duplicate/i);

    const duplicateTaskId = {
      ...validDocument,
      tasks: [validDocument.tasks[0], { ...validDocument.tasks[1], id: validDocument.tasks[0]!.id }],
    };
    expect(() => parsePersonalDataJson(serialize(duplicateTaskId))).toThrow(/duplicate/i);

    const duplicateLink = {
      ...validDocument,
      taskCategoryLinks: [
        ...validDocument.taskCategoryLinks,
        validDocument.taskCategoryLinks[0],
      ],
      metadata: {
        ...validDocument.metadata,
        recordCounts: { ...validDocument.metadata.recordCounts, taskCategoryLinks: 2 },
      },
    };
    expect(() => parsePersonalDataJson(serialize(duplicateLink))).toThrow(/duplicate/i);

    const inbox = {
      id: "44444444-4444-4444-8444-444444444444",
      type: "TASK_REMINDER",
      taskId: "22222222-2222-4222-8222-222222222222",
      taskTitle: "Complete report",
      dueDate: "2026-12-12",
      createdAt: "2026-12-01T08:00:00.123456Z",
      readAt: null,
    };
    const duplicateInboxDate = {
      ...validDocument,
      notificationInboxItems: [inbox, { ...inbox, id: "55555555-5555-4555-8555-555555555555" }],
      metadata: {
        ...validDocument.metadata,
        recordCounts: { ...validDocument.metadata.recordCounts, notificationInboxItems: 2 },
      },
    };
    expect(() => parsePersonalDataJson(serialize(duplicateInboxDate))).toThrow(/duplicate/i);
  });

  it("rejects broken category/task references and verifies the cloud snapshot counts", () => {
    const brokenLink = {
      ...validDocument,
      taskCategoryLinks: [
        {
          ...validDocument.taskCategoryLinks[0],
          categoryId: "44444444-4444-4444-8444-444444444444",
        },
      ],
    };
    expect(() => parsePersonalDataJson(serialize(brokenLink))).toThrow(/reference/i);

    const wrongCounts = {
      ...validDocument,
      metadata: {
        ...validDocument.metadata,
        recordCounts: { ...validDocument.metadata.recordCounts, trashedTasks: 0 },
      },
    };
    expect(() => parsePersonalDataJson(serialize(wrongCounts))).toThrow(/count/i);
  });

  it("rejects invalid dates, invalid task enums, and completion-state mismatches", () => {
    const invalidDate = {
      ...validDocument,
      tasks: [
        { ...validDocument.tasks[0], dueDate: "2026-02-30" },
        validDocument.tasks[1],
      ],
    };
    expect(() => parsePersonalDataJson(serialize(invalidDate))).toThrow(/date/i);

    const invalidEnum = {
      ...validDocument,
      tasks: [
        { ...validDocument.tasks[0], priority: "CRITICAL" },
        validDocument.tasks[1],
      ],
    };
    expect(() => parsePersonalDataJson(serialize(invalidEnum))).toThrow(/priority/i);

    const invalidCompletion = {
      ...validDocument,
      tasks: [
        { ...validDocument.tasks[0], completedAt: null },
        validDocument.tasks[1],
      ],
    };
    expect(() => parsePersonalDataJson(serialize(invalidCompletion))).toThrow(/completion/i);
  });

  it("rejects invalid timestamps and authentication material or unknown record fields", () => {
    const invalidTimestamp = {
      ...validDocument,
      categories: [
        { ...validDocument.categories[0], updatedAt: "not-a-timestamp" },
      ],
    };
    expect(() => parsePersonalDataJson(serialize(invalidTimestamp))).toThrow(/timestamp/i);

    const withSecret = {
      ...validDocument,
      tasks: [
        { ...validDocument.tasks[0], passwordHash: "not-exportable" },
        validDocument.tasks[1],
      ],
    };
    expect(() => parsePersonalDataJson(serialize(withSecret))).toThrow();
  });

  it("rejects invalid JSON and timezone or reminder preferences", () => {
    expect(() => parsePersonalDataJson("{" )).toThrow(/JSON/i);

    const invalidTimezone = {
      ...validDocument,
      preferences: { ...validDocument.preferences, timezone: "Not/A_Timezone" },
    };
    expect(() => parsePersonalDataJson(serialize(invalidTimezone))).toThrow(/timezone/i);

    const invalidReminderTime = {
      ...validDocument,
      preferences: {
        ...validDocument.preferences,
        notifications: {
          ...validDocument.preferences.notifications!,
          reminderTime: "25:61",
        },
      },
    };
    expect(() => parsePersonalDataJson(serialize(invalidReminderTime))).toThrow(/reminder/i);
  });
});

export interface NotificationPreferencesDto {
  taskRemindersEnabled: boolean;
  reminderTime: string;
}

export interface NotificationInboxItemDto {
  id: string;
  type: "TASK_REMINDER";
  taskId: string;
  taskTitle: string;
  dueDate: string;
  createdAt: string;
  readAt: string | null;
}

export interface NotificationInboxDto {
  items: NotificationInboxItemDto[];
  unreadCount: number;
}

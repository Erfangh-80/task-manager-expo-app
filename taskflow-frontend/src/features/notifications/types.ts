export interface NotificationPreferences {
  taskRemindersEnabled: boolean;
  reminderTime: string;
}

export interface NotificationInboxItem {
  id: string;
  type: "TASK_REMINDER";
  taskId: string;
  taskTitle: string;
  dueDate: string;
  createdAt: string;
  readAt: string | null;
}

export interface NotificationInboxResponse {
  items: NotificationInboxItem[];
  unreadCount: number;
}

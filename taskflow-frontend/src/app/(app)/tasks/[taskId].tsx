import { useLocalSearchParams } from "expo-router";

import { TaskFormScreen } from "../../../features/tasks/screens/TaskFormScreen";

export default function EditTaskRoute() {
  const params = useLocalSearchParams<{
    taskId?: string | string[];
  }>();
  const taskId = Array.isArray(params.taskId) ? params.taskId[0] : params.taskId;

  return <TaskFormScreen mode="edit" taskId={taskId} />;
}

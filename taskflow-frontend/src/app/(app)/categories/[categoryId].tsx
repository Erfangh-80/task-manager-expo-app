import { useLocalSearchParams } from "expo-router";

import { CategoryFormScreen } from "../../../features/categories/screens/CategoryFormScreen";

export default function EditCategoryRoute() {
  const params = useLocalSearchParams<{
    categoryId?: string | string[];
  }>();
  const categoryId = Array.isArray(params.categoryId)
    ? params.categoryId[0]
    : params.categoryId;

  return <CategoryFormScreen mode="edit" categoryId={categoryId} />;
}

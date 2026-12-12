import { useLocalSearchParams } from "expo-router";

import { CategoryTasksPreview } from "../../../../features/categories/screens/CategoryTasksPreview";

export default function CategoryTasksRoute() {
  const params = useLocalSearchParams<{
    categoryId?: string | string[];
    review?: string | string[];
  }>();
  const categoryId = Array.isArray(params.categoryId)
    ? params.categoryId[0]
    : params.categoryId;
  const review = Array.isArray(params.review) ? params.review[0] : params.review;

  if (!categoryId) {
    return null;
  }

  return (
    <CategoryTasksPreview
      categoryId={categoryId}
      reviewDeletion={review === "delete"}
    />
  );
}
